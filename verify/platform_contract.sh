#!/usr/bin/env bash
# Prints the path of WebSpace's platform_contract.tsv at the commit
# webspace.pin names, printed by its formal model's printer
# (test/formal_model/main.dart) and kept per commit, since a commit's
# contract never changes. WEBSPACE_REPO names another clone source, a local
# checkout among them.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
pin="$(tr -d '[:space:]' < "$here/webspace.pin")"
cache="${FORK_VERIFY_CACHE:-$HOME/.cache/fork-verify}/webspace"
repo="${WEBSPACE_REPO:-https://github.com/theoden8/webspace_app.git}"
out="$cache/platform_contract-$pin.tsv"
[ -s "$out" ] && { echo "$out"; exit 0; }

mkdir -p "$cache"
[ -d "$cache/tree/.git" ] || git clone -q --filter=blob:none --no-checkout "$repo" "$cache/tree" >&2
git -C "$cache/tree" fetch -q "$repo" "$pin" >&2
git -C "$cache/tree" checkout -q --force --detach "$pin" >&2

flutter="${FLUTTER:-fvm flutter}"
dart="${DART:-fvm dart}"
command -v fvm >/dev/null && { flutter="fvm flutter"; dart="fvm dart"; }
printed="$(mktemp -d)"
trap 'rm -rf "$printed"' EXIT
(
  cd "$cache/tree"
  $flutter pub get >/dev/null
  $dart tool/gen_l10n.dart >/dev/null
  status=0
  FORMAL_OUT="$printed" $flutter test test/formal_model/main.dart >"$printed/printer.log" 2>&1 || status=$?
  # The printer ends the run with 79 once it has written every file.
  [ "$status" = 79 ] || { cat "$printed/printer.log" >&2; echo "platform_contract: the printer exited $status" >&2; exit 1; }
) >&2
[ -s "$printed/platform_contract.tsv" ] || { echo "platform_contract: $pin prints no platform_contract.tsv" >&2; exit 1; }
cp "$printed/platform_contract.tsv" "$out"
echo "$out"
