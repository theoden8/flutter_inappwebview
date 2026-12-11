#!/usr/bin/env bash
# Every check of the verification branch, run locally before a push. Exit 0
# means all ran and passed: a missing tool fails the run, it never skips.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

for tool in node javac gradle g++; do
  command -v "$tool" >/dev/null || { echo "verify: no $tool on PATH" >&2; exit 1; }
done
flutter="${FLUTTER:-$(command -v flutter || echo "$(command -v fvm >/dev/null && echo 'fvm flutter')")}"
[ -n "$flutter" ] || { echo "verify: no flutter (or fvm) on PATH; set FLUTTER" >&2; exit 1; }
case "$flutter" in
  "fvm flutter") dart="fvm dart" ;;
  *) dart="$(dirname "$(command -v "$flutter")")/dart" ;;
esac
export FLUTTER="$flutter" DART="${DART:-$dart}"

echo "== node gates"
node --test 'verify/*.test.mjs'

echo "== platform interface (dart)"
(cd flutter_inappwebview_platform_interface && $flutter pub get >/dev/null && $flutter test)

echo "verify: all passed"
