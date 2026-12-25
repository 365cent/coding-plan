#!/usr/bin/env bash
# Submit updated site & agent-discovery URLs to IndexNow so participating
# search engines and AI surfaces (Bing / Copilot, AmazonBot, Yandex, Naver,
# Seznam, Yep, Internet Archive) re-crawl them promptly.
#
# Called automatically by .githooks/post-commit or manually via:
#   bash scripts/indexnow-submit.sh [--force] [--all] [--dry-run]
set -u

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
REPO_ROOT=$(cd "$SCRIPT_DIR/.." && pwd)

# Load optional local untracked overrides (e.g. INDEXNOW_ALL_ENGINES=1).
if [ -f "$REPO_ROOT/.env.notify.local" ]; then
  # shellcheck disable=SC1091
  . "$REPO_ROOT/.env.notify.local"
fi

if [ "${SKIP_POST_COMMIT_NOTIFY:-0}" = "1" ] || [ "${SKIP_INDEXNOW:-0}" = "1" ]; then
  echo "IndexNow: skipped via environment variable."
  exit 0
fi

DRY_RUN=0
FORCE="${NOTIFY_FORCE:-0}"
SUBMIT_ALL=0

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --force) FORCE=1; SUBMIT_ALL=1 ;;
    --all) SUBMIT_ALL=1 ;;
  esac
done

HOST="coding.mcppla.net"
KEY="d6e40cc859e9445e966d1760442505f8"
KEY_LOCATION="https://${HOST}/${KEY}.txt"
COOLDOWN_SEC="${INDEXNOW_COOLDOWN_SEC:-120}"
CONNECT_TIMEOUT="${INDEXNOW_CONNECT_TIMEOUT:-6}"
MAX_TIME="${INDEXNOW_MAX_TIME:-12}"

GIT_DIR=$(git -C "$REPO_ROOT" rev-parse --git-dir 2>/dev/null || true)
STATE_DIR=""
if [ -n "$GIT_DIR" ]; then
  case "$GIT_DIR" in
    /*) STATE_DIR="${GIT_DIR}/.notify-state" ;;
    *) STATE_DIR="${REPO_ROOT}/${GIT_DIR}/.notify-state" ;;
  esac
fi

# Rate-limit guard for rapid back-to-back commits.
if [ "$FORCE" != "1" ] && [ "$DRY_RUN" != "1" ] && [ -n "$STATE_DIR" ] && [ -f "$STATE_DIR/indexnow.ts" ]; then
  NOW=$(date +%s)
  LAST=$(cat "$STATE_DIR/indexnow.ts" 2>/dev/null || echo 0)
  ELAPSED=$((NOW - LAST))
  if [ "$ELAPSED" -lt "$COOLDOWN_SEC" ]; then
    echo "IndexNow: skipped (notified ${ELAPSED}s ago, cooldown ${COOLDOWN_SEC}s; use --force to override)."
    exit 0
  fi
fi

CORE_URLS=(
  "https://${HOST}/"
  "https://${HOST}/sitemap.xml"
  "https://${HOST}/llms.txt"
  "https://${HOST}/llms-full.txt"
  "https://${HOST}/api/plans.json"
  "https://${HOST}/auth.md"
  "https://${HOST}/.well-known/agent-card.json"
  "https://${HOST}/.well-known/mcp/server-card.json"
  "https://${HOST}/.well-known/api-catalog"
  "https://${HOST}/.well-known/openapi.yaml"
  "https://${HOST}/.well-known/agent-skills/index.json"
)
PING_URL="https://${HOST}/ping"

URLS=()
add_url() {
  local candidate="$1"
  local existing
  for existing in "${URLS[@]+"${URLS[@]}"}"; do
    if [ "$existing" = "$candidate" ]; then
      return
    fi
  done
  URLS+=("$candidate")
}

add_core_urls() {
  local u
  for u in "${CORE_URLS[@]}"; do
    add_url "$u"
  done
}

if [ "$SUBMIT_ALL" = "1" ] || [ -z "$GIT_DIR" ]; then
  add_core_urls
  add_url "$PING_URL"
else
  CHANGED_FILES=$(git -C "$REPO_ROOT" diff-tree --no-commit-id --name-only -r HEAD 2>/dev/null || true)
  if [ -z "$CHANGED_FILES" ]; then
    add_core_urls
    add_url "$PING_URL"
  else
    while IFS= read -r file; do
      [ -z "$file" ] && continue
      case "$file" in
        app/ping/*)
          add_url "$PING_URL"
          add_url "https://${HOST}/sitemap.xml"
          ;;
        lib/ping-endpoints.ts)
          add_url "$PING_URL"
          add_core_urls
          ;;
        app/*|components/*|lib/*|public/*|next.config.mjs|netlify.toml)
          add_core_urls
          if [ "$file" = "app/layout.tsx" ] || [ "$file" = "app/globals.css" ] || [ "$file" = "next.config.mjs" ]; then
            add_url "$PING_URL"
          fi
          ;;
      esac
    done <<EOF
$CHANGED_FILES
EOF
  fi
fi

if [ "${#URLS[@]}" -eq 0 ]; then
  echo "IndexNow: no site content URLs changed in HEAD; skipping (use --force to submit all)."
  exit 0
fi

# Build JSON urlList without external dependencies.
URL_LIST_JSON=""
for u in "${URLS[@]}"; do
  if [ -n "$URL_LIST_JSON" ]; then
    URL_LIST_JSON="${URL_LIST_JSON},
"
  fi
  URL_LIST_JSON="${URL_LIST_JSON}    \"${u}\""
done

PAYLOAD=$(cat <<EOF
{
  "host": "${HOST}",
  "key": "${KEY}",
  "keyLocation": "${KEY_LOCATION}",
  "urlList": [
${URL_LIST_JSON}
  ]
}
EOF
)

if [ "$DRY_RUN" = "1" ]; then
  echo "IndexNow [dry-run]: would submit ${#URLS[@]} URL(s):"
  echo "$PAYLOAD"
  exit 0
fi

TMP_DIR=$(mktemp -d 2>/dev/null || mktemp -d -t indexnow)
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

submit_endpoint() {
  local name="$1"
  local endpoint="$2"
  local code
  code=$(curl -sS -o /dev/null -w "%{http_code}" \
    --connect-timeout "$CONNECT_TIMEOUT" \
    --max-time "$MAX_TIME" \
    -X POST "$endpoint" \
    -H "Content-Type: application/json; charset=utf-8" \
    -d "$PAYLOAD" 2>/dev/null || true)
  code="${code:-000}"
  printf "%s\t%s\t%s\n" "$name" "$endpoint" "$code" > "${TMP_DIR}/${name}.res"
}

# Primary endpoints: shared global aggregator + Microsoft Bing (both fan out to
# all 7 IndexNow participants listed in indexnow.org/searchengines.json).
submit_endpoint "indexnow-global" "https://api.indexnow.org/indexnow" &
submit_endpoint "bing" "https://www.bing.com/indexnow" &
wait

PRIMARY_OK=0
for res in "${TMP_DIR}"/*.res; do
  [ -f "$res" ] || continue
  IFS=$(printf '\t') read -r name endpoint code < "$res"
  echo "IndexNow [${name}] (${#URLS[@]} URLs): HTTP ${code}"
  if [ "$code" = "200" ] || [ "$code" = "202" ]; then
    PRIMARY_OK=1
  fi
done

# Fall back to direct participant endpoints if both primary endpoints failed,
# or fan out to all engines explicitly when INDEXNOW_ALL_ENGINES=1.
if [ "$PRIMARY_OK" = "0" ] || [ "${INDEXNOW_ALL_ENGINES:-0}" = "1" ]; then
  submit_endpoint "amazonbot" "https://indexnow.amazonbot.amazon/indexnow" &
  submit_endpoint "yandex" "https://yandex.com/indexnow" &
  submit_endpoint "naver" "https://searchadvisor.naver.com/indexnow" &
  submit_endpoint "seznam" "https://search.seznam.cz/indexnow" &
  submit_endpoint "yep" "https://indexnow.yep.com/indexnow" &
  wait

  for name in amazonbot yandex naver seznam yep; do
    res="${TMP_DIR}/${name}.res"
    [ -f "$res" ] || continue
    IFS=$(printf '\t') read -r rname endpoint code < "$res"
    echo "IndexNow [${rname}] (${#URLS[@]} URLs): HTTP ${code}"
    if [ "$code" = "200" ] || [ "$code" = "202" ]; then
      PRIMARY_OK=1
    fi
  done
fi

if [ "$PRIMARY_OK" = "1" ] && [ -n "$STATE_DIR" ]; then
  mkdir -p "$STATE_DIR"
  date +%s > "$STATE_DIR/indexnow.ts"
fi
