#!/usr/bin/env bash
# Compiles the Android plugin's Java with javac against android.jar, its
# AndroidX dependencies and Flutter's embedding jar: a type check of every
# Java edit without a Flutter app, Gradle or an Android device.
#
# Downloads are cached in $FORK_VERIFY_CACHE (default ~/.cache/fork-verify).
# Prints what it compiled against, so a pass is told from an absence.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(dirname "$here")"
plugin="${ANDROID_PLUGIN_DIR:-$root/flutter_inappwebview_android/android}"
cache="${FORK_VERIFY_CACHE:-$HOME/.cache/fork-verify}/android"
platform="platform-36_r02"
# The engine of the Flutter release the fork pins (.fvmrc): bin/internal/engine.version at its tag.
engine="78fc3012e45889657f72359b005af7beac47ba3d"
mkdir -p "$cache"

for tool in javac gradle curl unzip; do
  command -v "$tool" >/dev/null || { echo "android_javac: no $tool on PATH" >&2; exit 1; }
done

if [ ! -f "$cache/android.jar" ]; then
  curl -fsSL "https://dl.google.com/android/repository/$platform.zip" -o "$cache/platform.zip"
  unzip -q -j -o "$cache/platform.zip" '*/android.jar' -d "$cache"
  rm "$cache/platform.zip"
fi

deps=$(sed -n "s/^ *implementation '\([^']*\)'.*/\1/p" "$plugin/build.gradle")
[ -n "$deps" ] || { echo "android_javac: no implementation lines in build.gradle" >&2; exit 1; }
key=$(printf '%s\n%s\n' "$deps" "$engine" | sha256sum | cut -c1-16)
jars="$cache/jars-$key"
if [ ! -d "$jars" ]; then
  work="$cache/resolve"
  rm -rf "$work"; mkdir -p "$work"
  # Gradle, not Maven: AndroidX pins exact ranges that conflict, and Gradle
  # takes the highest of them, as the Android build does.
  {
    echo 'repositories { google(); maven { url = uri("https://storage.googleapis.com/download.flutter.io") }; maven { url = uri("https://maven-central.storage-download.googleapis.com/maven2/") } }'
    echo 'configurations { create("deps") { attributes {'
    echo '  attribute(Usage.USAGE_ATTRIBUTE, objects.named(Usage::class.java, Usage.JAVA_RUNTIME))'
    echo '  attribute(Category.CATEGORY_ATTRIBUTE, objects.named(Category::class.java, Category.LIBRARY))'
    echo '} } }'
    echo 'dependencies {'
    while read -r dep; do echo "  \"deps\"(\"$dep\")"; done <<< "$deps"
    echo "  \"deps\"(\"io.flutter:flutter_embedding_debug:1.0.0-$engine\")"
    echo '}'
    echo 'tasks.register<Copy>("copyDeps") { from(configurations["deps"]); into("out") }'
  } > "$work/build.gradle.kts"
  echo 'rootProject.name = "android-javac"' > "$work/settings.gradle.kts"
  (cd "$work" && gradle -q --no-daemon copyDeps)
  mkdir -p "$work/jars"
  for f in "$work"/out/*; do
    case "$f" in
      *.aar)
        unzip -q -p "$f" classes.jar > "$work/jars/$(basename "$f" .aar).jar"
        mkdir -p "$work/jars/symbols"
        unzip -q -p "$f" R.txt > "$work/jars/symbols/$(basename "$f" .aar).txt" 2>/dev/null || true
        unzip -q -p "$f" AndroidManifest.xml | sed -n 's/.*package="\([^"]*\)".*/\1/p' | head -n 1 \
          > "$work/jars/symbols/$(basename "$f" .aar).pkg"
        ;;
      *.jar) cp "$f" "$work/jars/" ;;
    esac
  done
  mv "$work/jars" "$jars"
  rm -rf "$work"
fi

classpath="$cache/android.jar:$(find "$jars" -name '*.jar' | sort | paste -sd:)"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
node "$here/android_r.mjs" "$plugin/src/main/res" "$jars/symbols" \
  com.pichillilorenzo.flutter_inappwebview_android "$out/gen"
find "$plugin/src/main/java" "$out/gen" -name '*.java' > "$out/sources"
echo "android_javac: $(wc -l < "$out/sources") sources against $platform, $(find "$jars" -name '*.jar' | wc -l) jars, engine ${engine:0:10}"
status=0
javac -nowarn -Xlint:none -proc:none --release 17 -encoding UTF-8 -d "$out/classes" \
  -cp "$classpath" "@$out/sources" > "$out/log" 2>&1 || status=$?
grep -v '^Note: \|^Picked up ' "$out/log" || true
if [ "$status" -ne 0 ]; then
  echo "android_javac: javac failed ($status)" >&2
  exit "$status"
fi
echo "android_javac: ok"
