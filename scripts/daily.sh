#!/usr/bin/env bash
# Local alternative to .github/workflows/daily.yml (no GitHub needed; doesn't deploy).
#   scripts/daily.sh            # pipeline -> tests -> local git commit of data/ and out/
#   scripts/daily.sh --web      # ...then rebuild the local viewer (web/out)
# It never pushes. API failures don't stop it (events are flagged stale);
# a failing test does, so bad data is never committed.
set -euo pipefail
cd "$(dirname "$0")/.."

PY=".venv/bin/python"
[ -x "$PY" ] || { echo "missing $PY - see README (Setup)" >&2; exit 1; }

echo "== $(date -u +%FT%TZ) pipeline"
"$PY" -m pipeline.build

echo "== tests"
"$PY" -m pytest -q

if git rev-parse --verify -q HEAD >/dev/null; then
  git add data out
  if git diff --cached --quiet; then
    echo "== no data changes"
  else
    git commit -q -m "data: daily update $(date -u +%F)"
    echo "== committed $(git rev-parse --short HEAD)"
  fi
else
  echo "== no initial commit yet; skipping git (see README)"
fi

if [ "${1:-}" = "--web" ]; then
  echo "== rebuilding web/out"
  (cd web && npm run build >/dev/null)
fi
