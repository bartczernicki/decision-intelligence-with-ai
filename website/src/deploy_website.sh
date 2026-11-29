#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 || $# -gt 3 ]]; then
  echo "Usage: $0 <storage-account-name> [resource-group] [--dry-run]" >&2
  exit 1
fi

BOOK_STORAGE_ACCOUNT="$1"
shift
BOOK_RESOURCE_GROUP=""
BOOK_DRY_RUN=false
for argument in "$@"; do
  case "$argument" in
    --dry-run) BOOK_DRY_RUN=true ;;
    --*) echo "Unknown option: $argument" >&2; exit 1 ;;
    *)
      if [[ -n "$BOOK_RESOURCE_GROUP" ]]; then
        echo "Only one resource group may be supplied." >&2
        exit 1
      fi
      BOOK_RESOURCE_GROUP="$argument"
      ;;
  esac
done

BOOK_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$BOOK_REPO_ROOT"
# Keep SDK selection scoped to the website's global.json.
(
  cd "$BOOK_REPO_ROOT/website/src"
  dotnet run --project DecisionIntelligenceWithAI.Website.Build -c Release -- build
  dotnet run --project DecisionIntelligenceWithAI.Website.Build -c Release --no-build -- verify
)

# Azure Blob does not negotiate .br/.gz sidecars automatically. Upload raw files
# with the correct MIME types; compression can be configured at the CDN later.
# Grouping files preserves their relative names while avoiding one CLI call per
# blob. Only content-addressed framework assets receive an immutable cache.
BOOK_UPLOAD_STAGE="$(mktemp -d "${TMPDIR:-/tmp}/di-book-upload.XXXXXXXX")"
trap 'rm -rf -- "$BOOK_UPLOAD_STAGE"' EXIT
while IFS= read -r -d '' book_file; do
  book_relative="${book_file#website/dist/}"
  case "$book_relative" in
    *.br|*.gz|*.pdb|.DS_Store) continue ;;
    *.wasm) book_type=wasm ;;
    *.js|*.mjs) book_type=js ;;
    *.css) book_type=css ;;
    *.html) book_type=html ;;
    *.json|*.map) book_type=json ;;
    *.svg) book_type=svg ;;
    *.png) book_type=png ;;
    *.jpg|*.jpeg) book_type=jpg ;;
    *.webp) book_type=webp ;;
    *.gif) book_type=gif ;;
    *.pptx) book_type=pptx ;;
    *.xml) book_type=xml ;;
    *.txt) book_type=txt ;;
    *) book_type=bin ;;
  esac
  book_cache=short
  if [[ "$book_relative" == _framework/* && "$book_relative" =~ \.[a-z0-9]{8,}\.(wasm|js|json|css)$ ]]; then
    book_cache=long
  fi
  book_destination="$BOOK_UPLOAD_STAGE/$book_type-$book_cache/$book_relative"
  mkdir -p "$(dirname "$book_destination")"
  cp "$book_file" "$book_destination"
done < <(find website/dist -type f -print0)

shopt -s nullglob
for book_group in "$BOOK_UPLOAD_STAGE"/*; do
  book_group_name="${book_group##*/}"
  book_type="${book_group_name%-*}"
  case "$book_type" in
    wasm) book_mime='application/wasm' ;;
    js) book_mime='text/javascript; charset=utf-8' ;;
    css) book_mime='text/css; charset=utf-8' ;;
    html) book_mime='text/html; charset=utf-8' ;;
    json) book_mime='application/json' ;;
    svg) book_mime='image/svg+xml' ;;
    png) book_mime='image/png' ;;
    jpg) book_mime='image/jpeg' ;;
    webp) book_mime='image/webp' ;;
    gif) book_mime='image/gif' ;;
    pptx) book_mime='application/vnd.openxmlformats-officedocument.presentationml.presentation' ;;
    xml) book_mime='application/xml; charset=utf-8' ;;
    txt) book_mime='text/plain; charset=utf-8' ;;
    *) book_mime='application/octet-stream' ;;
  esac
  book_cache_control='public, max-age=300, must-revalidate'
  if [[ "$book_group_name" == *-long ]]; then
    book_cache_control='public, max-age=31536000, immutable'
  fi
  if "$BOOK_DRY_RUN"; then
    echo "Prepared $book_group_name: Content-Type=$book_mime; Cache-Control=$book_cache_control"
  else
    az storage blob upload-batch \
      --account-name "$BOOK_STORAGE_ACCOUNT" \
      --auth-mode login \
      --destination '$web' \
      --source "$book_group" \
      --content-type "$book_mime" \
      --content-cache-control "$book_cache_control" \
      --overwrite
  fi
done

if "$BOOK_DRY_RUN"; then
  echo "Dry run complete. No Azure requests were made."
elif [[ -n "$BOOK_RESOURCE_GROUP" ]]; then
  az storage account show \
    --name "$BOOK_STORAGE_ACCOUNT" \
    --resource-group "$BOOK_RESOURCE_GROUP" \
    --query "primaryEndpoints.web" \
    --output tsv
fi
