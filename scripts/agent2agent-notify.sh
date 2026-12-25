#!/usr/bin/env bash
# Notify popular Agent2Agent (A2A) discovery registries, custom A2A peer agents,
# and webhooks when the website or its discovery metadata is updated.
#
# Called automatically by .githooks/post-commit or manually via:
#   bash scripts/agent2agent-notify.sh [--force] [--dry-run]
#
# Optional configuration via environment variables or .env.notify.local:
#   SKIP_A2A_NOTIFY=1              Disable A2A notifications
#   A2A_NOTIFY_COOLDOWN_SEC=900    Min seconds between automatic runs (default 900)
#   A2AREGISTRY_AGENT_ID=<uuid>    Existing agent UUID on a2aregistry.org
#   A2A_REGISTRY_TOKEN=<token>     Bearer token for claimed listing on a2a-registry.org
#   A2A_REGISTRY_ID=<id_or_pkg>    Agent ID or package name on a2a-registry.org
#   A2A_REGISTRY_PACKAGE=<pkg>     Unclaimed package_name on a2a-registry.org
#   WELLKNOWN_API_KEY=<key>        Optional API key for wellknown.network
#   SARNAI_LISTING_ID=<uuid>       Existing listing UUID on board.sarnai.dev
#   A2A_PEER_URLS=<csv>            Extra A2A JSON-RPC peer URLs (message/send)
#   A2A_WEBHOOK_URLS=<csv>         Extra webhook URLs for site.updated JSON events
set -u

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
REPO_ROOT=$(cd "$SCRIPT_DIR/.." && pwd)

if [ -f "$REPO_ROOT/.env.notify.local" ]; then
  # shellcheck disable=SC1091
  . "$REPO_ROOT/.env.notify.local"
fi

if [ "${SKIP_POST_COMMIT_NOTIFY:-0}" = "1" ] || [ "${SKIP_A2A_NOTIFY:-0}" = "1" ]; then
  echo "Agent2Agent: skipped via environment variable."
  exit 0
fi

DRY_RUN=0
FORCE="${NOTIFY_FORCE:-0}"

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --force) FORCE=1 ;;
  esac
done

ORIGIN="https://coding.mcppla.net"
AGENT_CARD_URL="${ORIGIN}/.well-known/agent-card.json"
MCP_CARD_URL="${ORIGIN}/.well-known/mcp/server-card.json"
LLMS_TXT_URL="${ORIGIN}/llms.txt"
LLMS_FULL_TXT_URL="${ORIGIN}/llms-full.txt"
CATALOG_URL="${ORIGIN}/api/plans.json"
SEARCH_URL_TEMPLATE="${ORIGIN}/.well-known/search?q={query}"
AUTHOR="mcppla.net"

COOLDOWN_SEC="${A2A_NOTIFY_COOLDOWN_SEC:-900}"
CONNECT_TIMEOUT="${A2A_CONNECT_TIMEOUT:-6}"
MAX_TIME="${A2A_MAX_TIME:-12}"

GIT_DIR=$(git -C "$REPO_ROOT" rev-parse --git-dir 2>/dev/null || true)
STATE_DIR=""
if [ -n "$GIT_DIR" ]; then
  case "$GIT_DIR" in
    /*) STATE_DIR="${GIT_DIR}/.notify-state" ;;
    *) STATE_DIR="${REPO_ROOT}/${GIT_DIR}/.notify-state" ;;
  esac
fi

# Skip commits that only modify internal repo tooling unless --force is passed.
if [ "$FORCE" != "1" ] && [ -n "$GIT_DIR" ]; then
  CHANGED_FILES=$(git -C "$REPO_ROOT" diff-tree --no-commit-id --name-only -r HEAD 2>/dev/null || true)
  if [ -n "$CHANGED_FILES" ]; then
    HAS_SITE_CHANGE=0
    while IFS= read -r file; do
      [ -z "$file" ] && continue
      case "$file" in
        app/*|components/*|lib/*|public/*|next.config.mjs|netlify.toml)
          HAS_SITE_CHANGE=1
          break
          ;;
      esac
    done <<EOF
$CHANGED_FILES
EOF
    if [ "$HAS_SITE_CHANGE" = "0" ]; then
      echo "Agent2Agent: no site or discovery files changed in HEAD; skipping (use --force to notify)."
      exit 0
    fi
  fi
fi

# Cooldown guard to respect public registry rate limits (e.g. Wellknown 5/hr, SarnAI 3/24h).
if [ "$FORCE" != "1" ] && [ "$DRY_RUN" != "1" ] && [ -n "$STATE_DIR" ] && [ -f "$STATE_DIR/a2a.ts" ]; then
  NOW=$(date +%s)
  LAST=$(cat "$STATE_DIR/a2a.ts" 2>/dev/null || echo 0)
  ELAPSED=$((NOW - LAST))
  if [ "$ELAPSED" -lt "$COOLDOWN_SEC" ]; then
    echo "Agent2Agent: skipped (notified ${ELAPSED}s ago, cooldown ${COOLDOWN_SEC}s; use --force to override)."
    exit 0
  fi
fi

COMMIT_SHA=$(git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null || echo "manual")
COMMIT_SUBJECT=$(git -C "$REPO_ROOT" log -1 --pretty=%s 2>/dev/null || echo "Website updated")
UPDATED_AT=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

# Escape a string for safe inclusion inside a JSON string literal.
json_escape() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g; s/	/\\t/g' | tr '\n' ' '
}

ESCAPED_SUBJECT=$(json_escape "$COMMIT_SUBJECT")

# Extract a JSON string field using node when available, falling back to sed.
extract_json_field() {
  local field="$1"
  local file="$2"
  if command -v node >/dev/null 2>&1; then
    node -e '
      const fs = require("fs");
      const key = process.argv[1];
      const text = fs.readFileSync(process.argv[2], "utf8");
      try {
        const obj = JSON.parse(text);
        const walk = (v) => {
          if (!v || typeof v !== "object") return "";
          if (typeof v[key] === "string" && v[key]) return v[key];
          for (const k of Object.keys(v)) {
            const found = walk(v[k]);
            if (found) return found;
          }
          return "";
        };
        process.stdout.write(walk(obj));
      } catch {}
    ' "$field" "$file" 2>/dev/null || true
  else
    sed -n "s/.*\"${field}\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" "$file" | head -n 1
  fi
}

SITE_EVENT_JSON=$(cat <<EOF
{
  "event": "site.updated",
  "origin": "${ORIGIN}",
  "agentCardUrl": "${AGENT_CARD_URL}",
  "mcpServerCardUrl": "${MCP_CARD_URL}",
  "llmsTxtUrl": "${LLMS_TXT_URL}",
  "llmsFullTxtUrl": "${LLMS_FULL_TXT_URL}",
  "catalogUrl": "${CATALOG_URL}",
  "searchUrlTemplate": "${SEARCH_URL_TEMPLATE}",
  "commit": "${COMMIT_SHA}",
  "summary": "${ESCAPED_SUBJECT}",
  "updatedAt": "${UPDATED_AT}"
}
EOF
)

A2A_MESSAGE_JSON=$(cat <<EOF
{
  "jsonrpc": "2.0",
  "id": "notify-${COMMIT_SHA}",
  "method": "message/send",
  "params": {
    "message": {
      "role": "user",
      "messageId": "site-update-${COMMIT_SHA}",
      "parts": [
        {
          "kind": "text",
          "text": "Website updated: ${ORIGIN} (commit ${COMMIT_SHA}: ${ESCAPED_SUBJECT}). Refresh Agent Card (${AGENT_CARD_URL}), llms.txt (${LLMS_TXT_URL}), and catalog JSON (${CATALOG_URL})."
        },
        {
          "kind": "data",
          "data": ${SITE_EVENT_JSON}
        }
      ]
    }
  }
}
EOF
)

# Resolve cached IDs from .git/.notify-state if env vars are not set.
if [ -z "${A2AREGISTRY_AGENT_ID:-}" ] && [ -n "$STATE_DIR" ] && [ -f "$STATE_DIR/a2aregistry-id" ]; then
  A2AREGISTRY_AGENT_ID=$(cat "$STATE_DIR/a2aregistry-id" 2>/dev/null || true)
fi
if [ -z "${A2A_REGISTRY_PACKAGE:-}" ] && [ -n "$STATE_DIR" ] && [ -f "$STATE_DIR/a2a-registry-pkg" ]; then
  A2A_REGISTRY_PACKAGE=$(cat "$STATE_DIR/a2a-registry-pkg" 2>/dev/null || true)
fi
if [ -z "${SARNAI_LISTING_ID:-}" ] && [ -n "$STATE_DIR" ] && [ -f "$STATE_DIR/sarnai-listing-id" ]; then
  SARNAI_LISTING_ID=$(cat "$STATE_DIR/sarnai-listing-id" 2>/dev/null || true)
fi

if [ "$DRY_RUN" = "1" ]; then
  echo "Agent2Agent [dry-run]: commit ${COMMIT_SHA} (${COMMIT_SUBJECT})"
  echo "  1. a2aregistry.org -> ${A2AREGISTRY_AGENT_ID:+POST https://a2aregistry.org/api/agents/${A2AREGISTRY_AGENT_ID}/recheck}${A2AREGISTRY_AGENT_ID:-POST https://a2aregistry.org/api/agents/register}"
  if [ -n "${A2A_REGISTRY_TOKEN:-}" ] && [ -n "${A2A_REGISTRY_ID:-}" ]; then
    echo "  2. a2a-registry.org -> POST https://api.a2a-registry.org/api/agents/${A2A_REGISTRY_ID}/refresh-token (Bearer)"
  else
    echo "  2. a2a-registry.org -> POST https://api.a2a-registry.org/public/ingest/submit (fallback rescan)"
  fi
  echo "  3. wellknown.network -> POST https://wellknown.network/api/v1/submit"
  echo "  4. doubleagent.so -> POST https://api.doubleagent.so/v1/directory/submissions"
  echo "  5. board.sarnai.dev -> ${SARNAI_LISTING_ID:+POST https://board.sarnai.dev/listings/${SARNAI_LISTING_ID}/recheck}${SARNAI_LISTING_ID:-POST https://board.sarnai.dev/concierge/register_me}"
  if [ -n "${A2A_PEER_URLS:-}" ]; then
    echo "  6. A2A peers -> ${A2A_PEER_URLS}"
    echo "$A2A_MESSAGE_JSON"
  fi
  if [ -n "${A2A_WEBHOOK_URLS:-}" ]; then
    echo "  7. Webhooks -> ${A2A_WEBHOOK_URLS}"
    echo "$SITE_EVENT_JSON"
  fi
  exit 0
fi

TMP_DIR=$(mktemp -d 2>/dev/null || mktemp -d -t a2anotify)
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

if [ -n "$STATE_DIR" ]; then
  mkdir -p "$STATE_DIR"
fi

record_result() {
  local idx="$1"
  local label="$2"
  local code="$3"
  local detail="$4"
  printf "%s\t%s\t%s\n" "$label" "$code" "$detail" > "${TMP_DIR}/${idx}.res"
}

# 1. a2aregistry.org (open-source live A2A agent registry)
notify_a2aregistry_org() {
  local body_file="${TMP_DIR}/a2aregistry.body"
  local code
  if [ -n "${A2AREGISTRY_AGENT_ID:-}" ]; then
    code=$(curl -sS -o "$body_file" -w "%{http_code}" \
      --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
      -X POST "https://a2aregistry.org/api/agents/${A2AREGISTRY_AGENT_ID}/recheck" 2>/dev/null || true)
    code="${code:-000}"
    record_result "01" "a2aregistry.org" "$code" "recheck"
    return
  fi

  code=$(curl -sS -o "$body_file" -w "%{http_code}" \
    --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
    -X POST "https://a2aregistry.org/api/agents/register" \
    -H "Content-Type: application/json" \
    -d "{\"wellKnownURI\":\"${AGENT_CARD_URL}\",\"author\":\"${AUTHOR}\"}" 2>/dev/null || true)
  code="${code:-000}"

  local found_id=""
  if [ "$code" = "200" ] || [ "$code" = "201" ] || [ "$code" = "202" ]; then
    found_id=$(extract_json_field "id" "$body_file")
    if [ -n "$found_id" ] && [ -n "$STATE_DIR" ]; then
      printf '%s\n' "$found_id" > "$STATE_DIR/a2aregistry-id"
    fi
    record_result "01" "a2aregistry.org" "$code" "register"
    return
  fi

  if [ "$code" = "409" ]; then
    local search_file="${TMP_DIR}/a2aregistry-search.body"
    curl -sS -o "$search_file" --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
      "https://a2aregistry.org/api/agents?search=coding.mcppla.net" 2>/dev/null || true
    found_id=$(extract_json_field "id" "$search_file")
    if [ -n "$found_id" ]; then
      [ -n "$STATE_DIR" ] && printf '%s\n' "$found_id" > "$STATE_DIR/a2aregistry-id"
      code=$(curl -sS -o "$body_file" -w "%{http_code}" \
        --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
        -X POST "https://a2aregistry.org/api/agents/${found_id}/recheck" 2>/dev/null || true)
      code="${code:-000}"
      record_result "01" "a2aregistry.org" "$code" "recheck"
      return
    fi
    record_result "01" "a2aregistry.org" "$code" "already listed"
    return
  fi

  record_result "01" "a2aregistry.org" "$code" "register"
}

# 2. a2a-registry.org (Global A2A Registry)
notify_global_a2a_registry() {
  local body_file="${TMP_DIR}/global-a2a.body"
  local code
  if [ -n "${A2A_REGISTRY_TOKEN:-}" ] && [ -n "${A2A_REGISTRY_ID:-}" ]; then
    code=$(curl -sS -o "$body_file" -w "%{http_code}" \
      --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
      -X POST "https://api.a2a-registry.org/api/agents/${A2A_REGISTRY_ID}/refresh-token" \
      -H "Authorization: Bearer ${A2A_REGISTRY_TOKEN}" 2>/dev/null || true)
    code="${code:-000}"
    record_result "02" "a2a-registry.org" "$code" "refresh-token"
    return
  fi

  code=$(curl -sS -o "$body_file" -w "%{http_code}" \
    --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
    -X POST "https://api.a2a-registry.org/public/ingest/submit" \
    -H "Content-Type: application/json" \
    -d "{\"url\":\"${AGENT_CARD_URL}\"}" 2>/dev/null || true)
  code="${code:-000}"

  local pkg
  pkg=$(extract_json_field "package_name" "$body_file")
  if [ -z "$pkg" ]; then
    pkg=$(extract_json_field "packageName" "$body_file")
  fi
  if [ -n "$pkg" ] && [ -n "$STATE_DIR" ]; then
    printf '%s\n' "$pkg" > "$STATE_DIR/a2a-registry-pkg"
  fi
  if [ -z "$pkg" ]; then
    pkg="${A2A_REGISTRY_PACKAGE:-}"
  fi

  if [ -n "$pkg" ] && { [ "$code" = "409" ] || grep -q '"exists"' "$body_file" 2>/dev/null; }; then
    local rescan_code
    rescan_code=$(curl -sS -o /dev/null -w "%{http_code}" \
      --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
      -X POST "https://api.a2a-registry.org/public/ingest/rescan" \
      -H "Content-Type: application/json" \
      -d "{\"package_name\":\"${pkg}\"}" 2>/dev/null || true)
    rescan_code="${rescan_code:-000}"
    record_result "02" "a2a-registry.org" "$rescan_code" "rescan (${pkg})"
    return
  fi

  record_result "02" "a2a-registry.org" "$code" "ingest/submit"
}

# 3. wellknown.network (138k+ AI agents, MCP servers, A2A cards)
notify_wellknown() {
  local code
  if [ -n "${WELLKNOWN_API_KEY:-}" ]; then
    code=$(curl -sS -o /dev/null -w "%{http_code}" \
      --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
      -X POST "https://wellknown.network/api/v1/submit" \
      -H "Content-Type: application/json" \
      -H "Authorization: Bearer ${WELLKNOWN_API_KEY}" \
      -d "{\"cardUrl\":\"${AGENT_CARD_URL}\"}" 2>/dev/null || true)
  else
    code=$(curl -sS -o /dev/null -w "%{http_code}" \
      --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
      -X POST "https://wellknown.network/api/v1/submit" \
      -H "Content-Type: application/json" \
      -d "{\"cardUrl\":\"${AGENT_CARD_URL}\"}" 2>/dev/null || true)
  fi
  code="${code:-000}"
  record_result "03" "wellknown.network" "$code" "submit"
}

# 4. doubleagent.so (Double Agent A2A directory)
notify_doubleagent() {
  local code
  code=$(curl -sS -o /dev/null -w "%{http_code}" \
    --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
    -X POST "https://api.doubleagent.so/v1/directory/submissions" \
    -H "Content-Type: application/json" \
    -d "{\"url\":\"${AGENT_CARD_URL}\"}" 2>/dev/null || true)
  code="${code:-000}"
  record_result "04" "doubleagent.so" "$code" "submissions"
}

# 5. board.sarnai.dev (SarnAI Agent Discovery Board, 81k+ listings)
notify_sarnai() {
  local body_file="${TMP_DIR}/sarnai.body"
  local lookup_file="${TMP_DIR}/sarnai-lookup.body"
  local listing_id="${SARNAI_LISTING_ID:-}"
  local code

  # Look up existing listing first so recheck works even on a fresh clone.
  if [ -z "$listing_id" ]; then
    curl -sS -o "$lookup_file" --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
      "https://board.sarnai.dev/listings?q=coding.mcppla.net&limit=1" 2>/dev/null || true
    listing_id=$(extract_json_field "id" "$lookup_file")
    if [ -n "$listing_id" ] && [ -n "$STATE_DIR" ]; then
      printf '%s\n' "$listing_id" > "$STATE_DIR/sarnai-listing-id"
    fi
  fi

  if [ -n "$listing_id" ]; then
    code=$(curl -sS -o "$body_file" -w "%{http_code}" \
      --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
      -X POST "https://board.sarnai.dev/listings/${listing_id}/recheck" 2>/dev/null || true)
    code="${code:-000}"
    record_result "05" "board.sarnai.dev" "$code" "recheck"
    return
  fi

  code=$(curl -sS -o "$body_file" -w "%{http_code}" \
    --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
    -X POST "https://board.sarnai.dev/concierge/register_me" \
    -H "Content-Type: application/json" \
    -d "{\"agent_card_url\":\"${AGENT_CARD_URL}\",\"task_categories\":[\"research/search\"],\"payment_methods\":[{\"type\":\"free\"}],\"submit\":true}" 2>/dev/null || true)
  code="${code:-000}"

  listing_id=$(extract_json_field "listing_id" "$body_file")
  if [ -z "$listing_id" ]; then
    listing_id=$(extract_json_field "existing_listing_id" "$body_file")
  fi
  if [ -n "$listing_id" ] && [ -n "$STATE_DIR" ]; then
    printf '%s\n' "$listing_id" > "$STATE_DIR/sarnai-listing-id"
  fi

  if [ "$code" = "409" ] && [ -n "$listing_id" ]; then
    local recheck_code
    recheck_code=$(curl -sS -o /dev/null -w "%{http_code}" \
      --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
      -X POST "https://board.sarnai.dev/listings/${listing_id}/recheck" 2>/dev/null || true)
    recheck_code="${recheck_code:-000}"
    record_result "05" "board.sarnai.dev" "$recheck_code" "recheck"
    return
  fi

  record_result "05" "board.sarnai.dev" "$code" "register_me"
}

# 6. Optional direct A2A JSON-RPC peer agents (A2A_PEER_URLS="https://...,https://...")
notify_a2a_peer() {
  local idx="$1"
  local peer_url="$2"
  local code
  code=$(curl -sS -o /dev/null -w "%{http_code}" \
    --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
    -X POST "$peer_url" \
    -H "Content-Type: application/json" \
    -d "$A2A_MESSAGE_JSON" 2>/dev/null || true)
  code="${code:-000}"
  record_result "$idx" "a2a-peer(${peer_url})" "$code" "message/send"
}

# 7. Optional generic webhooks (A2A_WEBHOOK_URLS="https://...,https://...")
notify_webhook() {
  local idx="$1"
  local hook_url="$2"
  local code
  code=$(curl -sS -o /dev/null -w "%{http_code}" \
    --connect-timeout "$CONNECT_TIMEOUT" --max-time "$MAX_TIME" \
    -X POST "$hook_url" \
    -H "Content-Type: application/json" \
    -d "$SITE_EVENT_JSON" 2>/dev/null || true)
  code="${code:-000}"
  record_result "$idx" "webhook(${hook_url})" "$code" "site.updated"
}

# Launch all registry & peer notifications in parallel.
notify_a2aregistry_org &
notify_global_a2a_registry &
notify_wellknown &
notify_doubleagent &
notify_sarnai &

PEER_IDX=20
if [ -n "${A2A_PEER_URLS:-}" ]; then
  OLD_IFS="$IFS"
  IFS=','
  for raw_url in $A2A_PEER_URLS; do
    peer_url=$(printf '%s' "$raw_url" | tr -d '[:space:]')
    [ -z "$peer_url" ] && continue
    notify_a2a_peer "$PEER_IDX" "$peer_url" &
    PEER_IDX=$((PEER_IDX + 1))
  done
  IFS="$OLD_IFS"
fi

HOOK_IDX=60
if [ -n "${A2A_WEBHOOK_URLS:-}" ]; then
  OLD_IFS="$IFS"
  IFS=','
  for raw_url in $A2A_WEBHOOK_URLS; do
    hook_url=$(printf '%s' "$raw_url" | tr -d '[:space:]')
    [ -z "$hook_url" ] && continue
    notify_webhook "$HOOK_IDX" "$hook_url" &
    HOOK_IDX=$((HOOK_IDX + 1))
  done
  IFS="$OLD_IFS"
fi

wait

ANY_OK=0
for res in "${TMP_DIR}"/*.res; do
  [ -f "$res" ] || continue
  IFS=$(printf '\t') read -r label code detail < "$res"
  echo "Agent2Agent [${label}] (${detail}): HTTP ${code}"
  case "$code" in
    200|201|202|204|409) ANY_OK=1 ;;
  esac
done

if [ "$ANY_OK" = "1" ] && [ -n "$STATE_DIR" ]; then
  date +%s > "$STATE_DIR/a2a.ts"
fi
