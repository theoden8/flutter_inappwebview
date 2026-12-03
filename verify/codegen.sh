#!/usr/bin/env bash
# The platform interface's *.g.dart are the generators' output: deleted in a
# copy and built again, every one must come back byte for byte, and none may be
# committed without a declaration that makes it. A hand edit to a generated
# file, or a declaration changed without building, fails here.
#   codegen.sh [tree]   (default: this checkout)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tree="$(cd "${1:-$here/..}" && pwd)"
cache="${FORK_VERIFY_CACHE:-$HOME/.cache/fork-verify}"
work="$cache/dart/codegen-$(printf '%s' "$tree" | cksum | cut -d' ' -f1)"
flutter="${FLUTTER:-$(command -v flutter || echo 'fvm flutter')}"
dart="${DART:-$(command -v dart || echo 'fvm dart')}"
pkg=flutter_inappwebview_platform_interface

"$here/dart_tree.sh" "$tree" "$work" >/dev/null
cd "$work/$pkg"
find lib -name '*.g.dart' -delete
$flutter pub get >pub_get.log 2>&1 || { cat pub_get.log >&2; exit 1; }
$dart run build_runner build >build.log 2>&1 || { tail -30 build.log >&2; exit 1; }

drift=0
while IFS= read -r f; do
  if [ ! -f "$tree/$pkg/$f" ]; then
    echo "codegen: built but not committed: $pkg/$f" >&2; drift=1
  elif ! cmp -s "$f" "$tree/$pkg/$f"; then
    echo "codegen: differs from its build: $pkg/$f" >&2
    diff -u "$tree/$pkg/$f" "$f" | head -20 >&2 || true
    drift=1
  fi
done < <(find lib -name '*.g.dart' | sort)
while IFS= read -r f; do
  [ -f "$f" ] || { echo "codegen: committed, no declaration builds it: $pkg/$f" >&2; drift=1; }
done < <(cd "$tree/$pkg" && find lib -name '*.g.dart' | sort)
[ "$drift" = 0 ] || exit 1
echo "codegen: ok ($(find lib -name '*.g.dart' | wc -l) generated files match)"
