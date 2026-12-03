#!/usr/bin/env bash
# Copies a tree's Dart packages to a work dir and points every package at its
# siblings, as the app's dependency_overrides do: each pubspec names the
# hosted platform_interface, so analyzing in place checks the fork's packages
# against an upstream release that lacks the fork's types.
#   dart_tree.sh <tree> <work>
# The work dir keeps each package's .dart_tool and pubspec.lock between runs.
set -euo pipefail
tree="$(cd "$1" && pwd)"
work="$2"
mkdir -p "$work"
find "$work" -path '*/.dart_tool' -prune -o -type f ! -name pubspec.lock -print0 | xargs -0 rm -f
(cd "$tree" && git ls-files -co --exclude-standard -z \
  | grep -zE '^(dev_packages|flutter_inappwebview[a-z_]*)/' | grep -zv '/example/' \
  | tar --null -T - -cf -) | tar -xf - -C "$work"

pkgs=(flutter_inappwebview_platform_interface flutter_inappwebview_android
  flutter_inappwebview_ios flutter_inappwebview_macos flutter_inappwebview_linux
  flutter_inappwebview_web flutter_inappwebview_windows flutter_inappwebview)
for p in "${pkgs[@]}"; do
  {
    echo "dependency_overrides:"
    for q in "${pkgs[@]}"; do
      [ "$q" = "$p" ] || printf '  %s:\n    path: ../%s\n' "$q" "$q"
    done
  } > "$work/$p/pubspec_overrides.yaml"
done
printf '%s\n' "${pkgs[@]}"
