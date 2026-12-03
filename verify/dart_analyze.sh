#!/usr/bin/env bash
# The analyzer over every package of the fork, each resolved against its
# siblings (dart_tree.sh). An error or warning fails the run unless
# dart_analyze_debt.tsv lists it.
#   dart_analyze.sh [tree] [package...]   (default: this checkout, all)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tree="${1:-$here/..}"
shift || true
cache="${FORK_VERIFY_CACHE:-$HOME/.cache/fork-verify}"
work="$cache/dart/analyze-$(printf '%s' "$(cd "$tree" && pwd)" | cksum | cut -d' ' -f1)"
flutter="${FLUTTER:-$(command -v flutter || echo 'fvm flutter')}"
dart="${DART:-$(command -v dart || echo 'fvm dart')}"

mapfile -t all < <("$here/dart_tree.sh" "$tree" "$work")
pkgs=("${@:-${all[@]}}")

found="$(mktemp)"
trap 'rm -f "$found"' EXIT
for p in "${pkgs[@]}"; do
  (
    cd "$work/$p"
    $flutter pub get >pub_get.log 2>&1 || { cat pub_get.log >&2; exit 1; }
    dirs=(lib); [ -d test ] && dirs+=(test)
    # analyze exits non-zero on any finding; the debt list decides.
    { $dart analyze --format=machine "${dirs[@]}" 2>&1 || true; } \
      | awk -F'|' -v work="$work/" \
          'NF>7 && ($1=="ERROR" || $1=="WARNING") { sub(work, "", $4); print $4 "\t" $3 }'
  ) >> "$found"
done

debt="$here/dart_analyze_debt.tsv"
want="$(grep -v '^#' "$debt" | cut -f1,2 | sort)"
got="$(sort "$found")"
new="$(comm -13 <(echo "$want") <(echo "$got") | sed '/^$/d')"
gone="$(comm -23 <(echo "$want") <(echo "$got") | sed '/^$/d')"
if [ "${#pkgs[@]}" -lt "${#all[@]}" ]; then gone=""; fi
if [ -n "$new" ]; then echo "dart_analyze: new findings:" >&2; echo "$new" >&2; fi
if [ -n "$gone" ]; then echo "dart_analyze: listed debt no longer found, delete it:" >&2; echo "$gone" >&2; fi
[ -z "$new" ] && [ -z "$gone" ] || exit 1
echo "dart_analyze: ok (${#pkgs[@]} packages, $(echo "$want" | sed '/^$/d' | wc -l) listed)"
