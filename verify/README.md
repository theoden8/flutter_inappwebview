# Verification of the fork

## Goal

WebSpace ships against this fork. Each of the fork's own changes is held by
a check that runs locally without a device, so a regression in a fork patch
fails here before it reaches a WebSpace build.

- **A branch beside the fork, not a rewrite.** The verification branch is a
  privacy tag plus two kinds of commits: checks (`verify/`, tests), which
  change nothing that ships, and the fixes those checks found, each landing
  with its check. It moves to each new privacy tag by rebase; the fixes are
  carried into the privacy line from here.
- **Our patches and the seams the app crosses, not upstream.** Upstream's
  code is checked only where WebSpace depends on it: the settings map, the
  JS bridge, a callback whose default kills the app.
- **Local, never CI.** `verify/run.sh` (`npm run verify`) runs every check
  before a push. Exit 0 means all ran and passed; a missing tool fails the
  run instead of skipping it.
- **One check per step**, minutes to run and no device, counted only once
  it has caught a planted mistake that stays in its test. Shipped platforms
  only: Android, iOS, macOS, Linux.
- **What only a device can show is listed as owed**, never claimed.
- **Debt only shrinks.** A list in a gate fails on a new entry and on a fixed
  one that is still listed.

Needs Node 22, Java 17, Gradle and Flutter (`fvm flutter`, or `FLUTTER`).
Downloads for the Java check, and the Dart gates' work copies, are cached in
`~/.cache/fork-verify`.

The checks prefer what the toolchain already proves (the compilers, the
analyzer, the generators run again) over rewriting fork code into a checkable
shape; a fix lands only where a check found something.

## Gates

| Gate | Catches | Debt |
|---|---|---|
| [android_javac](android_javac.sh) | Java that does not compile: the Android plugin through `javac` against `android.jar`, its AndroidX dependencies and Flutter's embedding, with the `R` classes a library build generates. | none |
| [renderer_gone](renderer_gone.test.mjs) | an Android `WebViewClient` without `onRenderProcessGone`, whose default makes Chromium kill the app when the renderer goes (upstream #2945) | none |
| [compat_settings](compat_settings.test.mjs) | a `WebSettingsCompat` call outside `CompatSettings`, which a vendor WebView refuses with a `ClassCastException` (upstream #2893, #2397) | none |
| [apple_bridge](apple_bridge.test.mjs) | the iOS and macOS bridge script, run in Node as each Swift file builds it, leaving WebKit's rejection after dispose unhandled (upstream #2940) | none |
| [codegen](codegen.sh) | a `.g.dart` of the platform interface that is not what its declaration builds: deleted in a copy, built again by `build_runner`, compared byte for byte (a hand edit, or a declaration changed without building) | none |
| [dart_analyze](dart_analyze.sh) | an analyzer error or warning in any package, each resolved against its siblings as the app's `dependency_overrides` resolve them (a package's own pubspec names the hosted interface, which lacks the fork's types), so an interface change a platform does not follow fails | [dart_analyze_debt.tsv](dart_analyze_debt.tsv) |
| [method_channels](method_channels.mjs) | a method the Dart side of a platform package invokes that no native handler answers (Java's `onMethodCall`, Swift's `handle(_ call:)`, quoted or by method enum; Linux's `strcmp(method, ...)`), and an event native code sends that no Dart handler takes. Matched by name across the package, so a call answered on another channel passes; what it reports is never answered at all | [method_channels_debt.tsv](method_channels_debt.tsv) |
| [when_destroyed](when_destroyed.mjs) | the fork breaking what webspace's model of the process-wide proxy rule takes of it (`formal/process_route.tla`, `Gone`, PROXY-008): `whenWebViewDestroyed` answered while a native view with that id is live or disposing, waiters answered before the destroy, a dispose that cannot reach it, or waiters left when the Linux manager goes | none |
| [platform_contract](platform_contract.mjs) | a call webspace's model awaits (its printed `platform_contract.tsv`, at the commit [webspace.pin](webspace.pin) names) that the fork does not answer on that channel and platform: the Dart file opening the channel does not send the method, or no handler of the channel answers it. A channel's handlers are the native unit declaring its name, when it dispatches, and each `*ChannelDelegate` that unit names, so a method answered only on another channel fails here where `method_channels` passes | [platform_contract_debt.tsv](platform_contract_debt.tsv) |
| [patch_ledger](patch_ledger.mjs) | a `[WebSpace fork patch]` site the [ledger](patch_ledger.tsv) does not list, a row whose site is gone, a gate name with no gate, and the held count falling below its floor in [levels.tsv](levels.tsv), or rising without the floor being raised | the owed rows |
| [settings_seam](settings_seam.mjs) | a key `InAppWebViewSettings.toMap()` sends to a platform its `@SupportedPlatforms` names, which that platform's parser drops: no `case` in Android's `parse()`, no lookup in Linux's constructor, or on iOS and macOS neither a read in `parse()` nor a property Objective-C can see (webspace_app BUG-014, caution 7) | [settings_seam_debt.tsv](settings_seam_debt.tsv) |

Platforms: Android, iOS, macOS, Linux, the ones webspace_app ships. Windows
and web are not read.

Dart: `flutter_inappwebview_platform_interface/test/`, run by `run.sh`.

## The ledger

Every `[WebSpace fork patch]` in the code is a row of
[patch_ledger.tsv](patch_ledger.tsv): held by the gates it names, or owed
with what would hold it. A gate is named only where breaking what the marker
says fails it; one that only compiles the file holds nothing there.
CHANGELOG entries are not read, and `.g.dart` copies are held to their
declaration by `codegen`. Today 27 of 102 are held.

## The app's contract

`platform_contract.sh` checks out the pinned webspace commit into the cache
(`WEBSPACE_REPO` names another source, a local checkout among them), runs its
formal printer and keeps the contract per commit. The pin moves when the app
changes what it awaits of the fork, as `pubspec.yaml` there moves to this
fork's tag. The refusals column is read, not held: the app turns some
platform errors into reply values at its own wrapper (`ContainerNative`
answers `false`), which the fork cannot see.

## Next steps

One at a time, each its own gate with its planted mistakes, in the order of
owed rows each would retire:

1. **The contract's refusals.** Each native error exit of a contract
   method (Java's `result.error`, Swift's `FlutterError`, Linux's
   `fl_method_error_response_new`) against the row's refusals, once webspace
   prints which of its wrappers answer an error as a value. The orderings the
   model assumes stay source checks here: `when_destroyed` holds the first.
2. **JS bridge frame identity, SEC-045** (8 rows). The injected bridge
   scripts in Node: main frame only on Linux, origin from the engine on
   Android.
3. **User agent metadata seam** (6 rows). The keys `UserAgentMetadata.toMap`
   sends against `InAppWebView.buildUserAgentMetadata`, and a platform
   interface test through the public library for the export and the
   constructor parameter.
4. **Readback seam** (2 rows). Every key a parser reads, its `toMap()` /
   `toFlValue()` writes back, so `getSettings()` (which webspace_app's
   `settings_seam_test.dart` compares against) reports what the engine holds.
5. **Enum reads that fail closed.** 20 generated `fromMap` reads end in `!`,
   so a value a newer OS sends that the Dart enum lacks throws inside the
   event (as `WebResourceError` did, upstream #2900): `PermissionRequest`,
   `ConsoleMessage`, `ShowFileChooserRequest`, `WebMessage`, `UserScript`,
   `FindSession`, `PermissionResponse`, `WebsiteDataRecord`, `ScreenshotConfiguration`,
   `TrustedWebActivityImmersiveDisplayMode`, two in `InAppWebViewSettings` and
   the Windows process types. A fallback in the generator, which the
   codegen gate then holds every `.g.dart` to.
6. **Swift type check.** The iOS and macOS sources through `swiftc
   -typecheck` on Linux, as webspace_app's `tool/swift_typecheck` does. It
   compiles 30 owed sites but holds none of what WebKit does with them.
7. **Native shared state (BUG-007).** The fork's Java, Kotlin and Swift
   fields reached from a callback thread, held to one owner or one lock.
