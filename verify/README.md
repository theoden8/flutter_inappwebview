# Verification of the fork

Checks over the fork's own seams, cheapest first. `npm run verify` runs them
all, in CI on every push; each counts only once it has caught a planted
mistake, which stays in its test as the proof.

Debt is a list in the gate that only shrinks: a new defect fails the run, and
so does a listed one that has been fixed, until its line goes.

## Gates

| Gate | Catches | Debt |
|---|---|---|
| [android_javac](android_javac.sh) | Java that does not compile: the Android plugin through `javac` against `android.jar`, its AndroidX dependencies and Flutter's embedding, with the `R` classes a library build generates. Needs Java 17, Gradle and Node; downloads are cached in `~/.cache/fork-verify`. | none |
| [settings_seam](settings_seam.mjs) | a key `InAppWebViewSettings.toMap()` sends to a platform its `@SupportedPlatforms` names, which that platform's parser drops: no `case` in Android's `parse()`, no lookup in Linux's constructor, or on iOS and macOS neither a read in `parse()` nor a property Objective-C can see (webspace_app BUG-014, caution 7) | [settings_seam_debt.tsv](settings_seam_debt.tsv) |

Platforms: Android, iOS, macOS, Linux, the ones webspace_app ships. Windows
and web are not read.

## Next steps

One at a time, each its own gate with its planted mistakes:

1. **Readback seam.** Every key a parser reads, its `toMap()` / `toFlValue()`
   writes back, so `getSettings()` (which webspace_app's
   `settings_seam_test.dart` compares against) reports what the engine holds.
2. **Method channel seam.** Every method the Dart side invokes on a channel the
   fork added (containers, proxy, web extensions) has a handler on each
   platform that claims it.
3. **Swift type check.** The iOS and macOS sources through `swiftc
   -typecheck` on Linux, as webspace_app's `tool/swift_typecheck` does.
4. **JS bridge frame identity (SEC-045).** The injected bridge scripts in
   jsdom: main frame only on Linux, origin from the engine on Android.
5. **Native shared state (BUG-007).** The fork's Java, Kotlin and Swift
   fields reached from a callback thread, held to one owner or one lock.
