# Changelog

## [0.8.28] - 2026-12-29

### Changed

- Dependabot: bump the Pi SDK dev/test packages (`@earendil-works/pi-agent-core`,
  `@earendil-works/pi-ai`, `@earendil-works/pi-coding-agent` and
  `@earendil-works/pi-tui`) from 1.8.0 to 1.10.0 while keeping the exact
  `package.json` pin style and updating the lockfile with npm.
  `scripts/pi-sdk-smoke.mjs` moves its exact `expectedSdkVersion` pin from
  1.8.0 to 1.10.0 so the strict guard accepts the bump; it still compares both
  the `package.json` devDependencies and the installed `node_modules` versions
  by strict equality and fails closed on either mismatch.
  `docs/verification/pi-sdk-smoke.json` is re-recorded from a real 1.10.0 host
  run on macOS (`platform: darwin`, 5/5 cases, `pi-sdk-behavior-v2`) and now
  carries the 1.10.0 `sdk_versions` plus the `host_shell` evidence and
  `expectedVersion` at 1.10.0. The 1.9.0–1.10.0 changes that could reach this
  package — codemode `api()`/pending namespaces (including 1.10.0's
  `reachesTools` change), Google AI Ultra sign-in, ranked/labelled models,
  llama.cpp thinking levels, the system prompt `model` section and pi-tui
  transcript/width-measurement performance work — have no call sites here.
  The bridge and tests use only `matchesKey`, `Key`, `Text`, `CURSOR_MARKER`,
  `truncateToWidth` and `visibleWidth` from pi-tui, the
  `ExtensionAPI`/`ExtensionContext` types and `discoverAndLoadExtensions` from
  pi-coding-agent, all unchanged at 1.10.0.

### Fixed

- Keep the stale-run `takt resume` lifecycle test deterministic under macOS
  PTY scheduling. Its fake `takt` left terminal echo enabled, so the echoed
  Enter arrived as a screen update before the delayed stale-run error and the
  resume check could accept it before the error line was parsed. The fake now
  enables raw mode like the real TAKT TUI, so only application output advances
  the resume check; the rejection assertion and the bridge behavior are
  unchanged.

## [0.8.27] - 2026-12-22

### Changed

- Dependabot: chore(deps-dev): bump the npm-dependencies group across 1 directory with 3 updates (#68).

## [0.8.26] - 2026-12-08

### Changed

- Pin the Pi SDK dev/test packages to 1.8.0 and verify compatibility in the
  actual Pi host. `scripts/pi-sdk-smoke.mjs` moves its exact
  `expectedSdkVersion` pin from 1.7.0 to 1.8.0 so the guard accepts the
  Dependabot bump. The guard keeps comparing both the `package.json`
  devDependencies and the installed `node_modules` versions by strict equality
  and still fails closed on either mismatch; it is not relaxed to a range or
  skipped. `docs/verification/pi-sdk-smoke.json` is re-recorded from a real
  1.8.0 host run (5/5 cases, `pi-sdk-behavior-v2`) and now carries the 1.8.0
  `sdk_versions` plus the `host_shell` evidence and `expectedVersion` at 1.8.0.
  The 1.8.0 changes that could reach this package — `getShellConfig()`
  returning `commandTransport: "env"` with `SHELL_COMMAND_ENV_VAR` for
  `bash.exe`, `SessionManager.open(path)` defaulting `sessionDir` to the
  session cwd, and the renamed OpenRouter chat-completions image API — have no
  call sites here. The bridge uses only `matchesKey`, `Key`, `Text`,
  `truncateToWidth` and `visibleWidth` from pi-tui, plus the
  `ExtensionAPI`/`ExtensionContext` types and `discoverAndLoadExtensions` from
  pi-coding-agent, all unchanged at 1.8.0.

## [0.8.25] - 2026-12-08

### Fixed

- Keep the sanitized error excerpt on the `/takt:status` overlay's `log details`
  line when the other diagnostic parts fill the cap. `renderLogDetails()` in
  `lib/takt-widget.ts` built the parts in a fixed order (step, phase, workers,
  event type, status, error) and then kept only the first
  `MAX_LOG_DETAIL_PARTS` (4), so a failing run carrying all six fields dropped
  `status` and `error: …` — the only failure evidence the overlay shows. The
  error part now reserves the last slot: when a message is present the
  non-error parts are capped to `MAX_LOG_DETAIL_PARTS - 1` and the error
  excerpt is appended, so it survives whenever it exists. The non-error order
  stays stable, the joined-part cap and the malformed-line suffix
  (`· N malformed`) are unchanged, and a new widget test drives the full
  six-field diagnostic through `renderTaktDetails()`.

## [0.8.24] - 2026-12-07

### Fixed

- Show the bridge lifecycle stage in the `/takt:status` progress line.
  `lib/takt-progress.ts` already renders
  `bridge [########>-----------] 3/6 stage waiting prompt` for the `clearing` /
  `starting` / `waiting_prompt` / `pasting` / `sending_go` / `running` ladder, but
  its only production caller, `renderTaktDetails()` in `lib/takt-widget.ts`,
  passed just `{ run: activeRun }`, so the bridge branch was reachable only from
  tests. While a bridge-owned PTY was preparing there is no
  run metadata yet, `activeRun` is `undefined`, and the overlay printed no
  progress line at all — "nothing happened yet" looked identical to a stall even
  though `TaktSummary.stage` carried the stage and the live widget row already
  showed `— waiting for prompt`. `renderTaktDetails()` now hands `summary.stage`
  to `renderTaktWorkflowProgress()` as `bridgeStage` when it is a known exec
  stage. Run metadata keeps precedence, so an active run's workflow/step line
  still wins and no bridge line is printed next to it; a stage outside the bridge
  ladder (`idle`, `waiting_go`, `completed`, …) prints no progress line; and the
  existing `stage: <value>` line is unchanged, so the progress line only adds
  position. `docs/usage.md` and `docs/architecture.md` no longer describe the
  overlay progress line as workflow-only.

## [0.8.23] - 2026-12-07

### Changed

- Localise the `/takt:status` diagnostic overlay so `/takt:lang` also applies to
  it. `renderTaktDetails()` and `renderLogDetails()` in `lib/takt-widget.ts`
  returned hardcoded English (`TAKT status`, `project:`, `running:`, `session:`,
  `last exit:`, `runs:`, `last error:`, and the `log details: …` lines) plus the
  plain session state words, so a Japanese widget (`/takt:lang ja`) still showed
  a bilingual screen while the live project stack was fully translated and
  `tests/takt-widget.test.mjs` locked the English in. The overlay labels and the
  session state words (`live`/`stale`/`completed`/`unknown`) now render through
  the shared `t()` table in `lib/takt-i18n.ts` with new `en` and `ja` entries, so
  the widget and the overlay draw from one message table and cannot drift apart.
  Machine values stay verbatim in every language: the project path, `pid`, the
  `stage` identifier, `last exit: code=… signal=…`, the run `slug`/`task` text,
  log event-type/status tokens, and the ASCII workflow progress line. English
  output is byte-identical to before. The widget test now pins the language
  before asserting and gains a Japanese overlay case.

## [0.8.22] - 2026-12-07

### Fixed

- Write `projects.json` and `profiles.json` atomically so an interrupted save
  cannot drop registrations. `saveJsonRegistryEntries` wrote the registry with a
  single `writeFileSync`, so a crash, a full disk, or a killed Pi during the
  write left a truncated file, and the tolerant load then reported **no**
  projects and **no** profiles without a warning. Registry saves now write a
  sibling temporary file (`<file>.<pid>.<random>.tmp`) and `renameSync` it over
  the target, mirroring the run metadata and `.takt/tasks.yaml` writers; the
  document shape (`{ "version": 1, ... }`, two-space JSON, trailing newline) is
  unchanged. A failed save removes only its temporary file and leaves the
  existing registry readable instead of deleting it as a fallback, and a
  replacement keeps the mode of the file it replaces so a private registry is
  not widened to the umask default. Only a missing registry counts as absent;
  one that exists but cannot be read is no longer presented as an empty one:
  `loadProjectPathsWithSkipped()` returns a `failure` naming the file and the
  bridge warns once at load, the same way it already names a skipped folder. A
  genuinely absent registry stays silent, so a first run does not warn, and
  `profiles.json` keeps its tolerant load so a hand-edited profile file still
  cannot block Pi start.

## [0.8.21] - 2026-12-07

### Fixed

- Accept pasted text in the TAKT search picker instead of ignoring it.
  `SearchableListController.handleInput` only appended single printable
  characters, so a bracketed paste (`ESC[200~…ESC[201~`) or any
  multi-character chunk a terminal delivers in one read was dropped and the
  list never filtered to the pasted model or workflow id. The controller now
  recognises bracketed paste (with or without the terminator in the same
  chunk) and treats other multi-character chunks as paste-like input, keeping
  only printable characters after stripping ANSI escape sequences and control
  characters. Escape, Enter, arrows and backspace keep their existing
  behaviour, and a control-only chunk with no printable content is still
  ignored.

## [0.8.20] - 2026-12-05

### Changed

- Refresh `README.md` against the template README rules. The shipped README now
  carries a one-line pitch under the title and the required `What this is`,
  `Features`, `Quick start`, `Package contents`, `Development`, `Release`,
  `Docs`, `Security`, `Links`, and `License` sections, so npm readers get install
  steps, the shipped file set, and the vulnerability-reporting entry point
  without leaving the package page. `Commands` and `Configuration` keep their
  technical content; the local absolute path in the profile example is now a
  placeholder, and the internal registry wording no longer names a private
  vault.

### Fixed

- Point the Trusted Publishing badge at `docs/release.md` inside this repository
  instead of the generic npm provenance page, matching the released
  `auto-release.yml` → `publish.yml` flow.

## [0.8.19] - 2026-12-04

### Fixed

- Report a registered project folder that is missing at load instead of dropping
  it silently. `loadProjectPaths` filtered the registry with `existsSync`, so a
  folder that was moved, renamed, deleted, or temporarily unmounted disappeared
  from the project stack without a message, and the next `persistProjects()`
  wrote only the survivors back — permanently erasing the entry from
  `projects.json` even though the README documents the registries as durable.
  The registry load now also returns the entries it skipped
  (`loadProjectPathsWithSkipped()`), the bridge warns once per skipped folder
  with its path and reason, and every registry save keeps those entries in the
  file so a folder that becomes available again returns to the stack at the
  next Pi start. An
  explicit `/takt:project:remove` is still the only path that prunes a
  registration.

## [0.8.18] - 2026-12-04

### Fixed

- Count double-width characters as two columns when shortening the TAKT widget's
  `↳ failed:` line. The old UTF-16 slice measured code units, so CJK/Japanese
  failure text could exceed the widget width and wrap a stray line, and the cut
  could split a surrogate pair or combining sequence. The failure line now uses
  a width-aware tail truncation (`truncateTail`) built on the same grapheme
  segmentation and `visibleWidth()` helpers as `elideMiddle`.

## [0.8.17] - 2026-11-30

### Changed

- Pin the Pi SDK dev/test packages to 1.7.0 and verify compatibility in the actual Pi host. The 1.7.0 release removes the install-telemetry settings API (`getEnableInstallTelemetry` / `setEnableInstallTelemetry`, `PI_TELEMETRY`), which this package never used.

## [0.8.16] - 2026-11-24

### Changed

- Pin the Pi SDK dev/test packages to 1.6.0 and verify compatibility in the actual Pi host.

## [0.8.15] - 2026-11-21

### Changed

- Pin the Pi SDK dev/test packages to 1.5.2 and verify compatibility in the actual Pi host.

## [0.8.14] - 2026-11-13

### Fixed

- Isolate the real-Pi SDK smoke from the operator's user-level state. The smoke
  host loads this package, so it resolves the same roots a real Pi session uses:
  the `pi-takt-bridge` project/profile registries under `APPDATA`
  (`XDG_CONFIG_HOME` on Unix), the `os.tmpdir()/.pm-*` PTY broker descriptors,
  and the TAKT global config and CLI. Redirecting only
  `PI_CODING_AGENT_DIR`/`PI_OFFLINE` left those pointing at the live setup: the
  host enumerated the real project registry, attached to a running TAKT broker,
  and its `session_shutdown` sent that broker `shutdown`, which stopped the
  operator's run.
- The smoke now runs every host with `APPDATA`/`XDG_CONFIG_HOME`,
  `TEMP`/`TMP`/`TMPDIR`, `TAKT_CONFIG_DIR` and `TAKT_COMMAND` inside a throwaway
  root, backed by a managed fake TAKT CLI and fake PTY broker endpoints. New
  assertions fail the run if an host attaches to the operator-shaped bait
  endpoint or registry, if a child process loses the isolation, or if a mutating
  TAKT subcommand (`run`/`exec`/`clear`/`resume`/`stop`) is ever invoked. A
  negative-control host proves the bait fixture really detects a lost isolation.
- Keep the fake broker's Unix socket path inside macOS's 104-byte
  `sockaddr_un.sun_path` limit. The socket was nested under the throwaway root
  plus `.pm-<identity>`, which passed the limit on hosted macOS runners (a
  ~55-byte `TMPDIR`), so the endpoint died with `EINVAL` and `test
  (macos-latest)` failed with `fake TAKT broker ... did not become ready (exit
  1, descriptor missing)`. The descriptor stays under the run's root; the socket
  now uses the first base that fits (the run's `tempRoot`, then `/tmp`), and
  reports the measured length when none does.
- Drop inherited `NODE_OPTIONS` from the smoke child environment. A
  `--require`/`--import` preload would run inside every Pi host before the
  package loads and could read the user-level state the harness redirects.
- Require evidence from every isolated host. The isolated endpoint counters are
  aggregate, so `smoke_config_isolated` now compares per-host deltas: all five
  isolated hosts must each connect, take a snapshot and shut the endpoint down,
  and a run where only one host ever attached fails.
- Make the negative control exercise a *lost* override. The isolated environment
  is now the operator-shaped bait layout plus the overrides, so dropping one
  override falls back to bait (observable) instead of to a live registry or PTY
  broker. The control host runs with that fallback alone and must attach to the
  bait endpoint and shut it down.

## [0.8.13] - 2026-11-08

### Changed

- Pin the Pi SDK dev/test packages to 1.5.0 and verify compatibility in the actual Pi host.

## [0.8.12] - 2026-11-03

### Changed

- Make the README local-development quickstart cloneable and runnable from a fresh checkout.

## [0.8.11] - 2026-11-02

### Changed

- Share JSON persistence between the project and profile registries.

## [0.8.10] - 2026-10-21

### Changed

- Avoid redundant idle fullscreen-focus renders when sessions publish screen
  changes; retain polling renders for sessions without a screen subscription.

## [0.8.9] - 2026-10-20

### Fixed

- Allow the pinned `node-pty@1.1.0` install script. `publish.yml` upgrades to
  `npm@latest`, and npm 12 skips install scripts that are not listed in
  `allowScripts`. The native binding never builds, the PTY broker exits before
  writing its descriptor, and publish validation fails with ENOENT under
  `/tmp/.pm-*`.

## [0.8.8] - 2026-10-20

### Fixed

- Run the node-pty helper preparation in `publish.yml` before validation, matching
  `ci.yml`. Without the `spawn-helper` chmod the PTY broker cannot start and the
  lifecycle tests fail with an ENOENT on the broker descriptor, which blocked the
  first publish attempt for 0.8.7.

## [0.8.7] - 2026-10-20

### Added

- Restore the release path with three independent authorization barriers: a
  dispatch-only trigger, the protected `release` environment restricted to
  `main`, and a required `release_authorized` input. The environment supplies
  the boundary that a branch-editable `github.ref` condition cannot.

### Changed

- `scripts/release-trigger-contract.mjs` now enforces this protected shape instead
  of rejecting every privileged workflow. Each barrier has a negative case in
  `tests/release-trigger-contract.test.mjs`, so removing one fails CI.

## [0.8.6] - 2026-10-20

### Changed

- Direct README users to GitHub for the current repository version because the
  separately released npm package may lag behind.

## [0.8.5] - 2026-10-17

### Changed

- Disable privileged release and publication workflows until a trusted external
  authorization boundary is configured.

## [0.8.4] - 2026-10-16

### Changed

- Pin the Pi SDK dev/test packages to 1.2.0 while retaining the published peer
  ranges, and verify the actual Pi host and native shell against those pins.

## [0.8.3] - 2026-10-12

### Changed

- Pin the Pi SDK dev/test packages to 1.1.0 while retaining the published peer
  ranges. Add actual Pi RPC smoke coverage for extension registration, mode
  command handling, error reporting, reload cleanup, and the native shell.

## [0.8.2] - 2026-09-30

### Changed

- Update `@earendil-works/pi-*` dependencies to `0.99.1`.


## 0.8.1 - 2026-09-22

- Stop an operator takeover from racing queue auto-continue. `takt_exec_prompt`,
  `takt_run_workflow`, `takt_resume_run`, `/takt:exec`, and `takt_stop` ended
  the queue session only after stopping and refreshing the project, so their own
  refresh could arm and start another `takt run` in the middle of the teardown.
  The takeover then failed with "TAKT process is already running" and the
  automatic chain survived the operator's intent. Operator paths now end the
  queue session before the current run is touched.
- Drop an armed continuation once the project stage has left `completed`, so a
  stop or takeover that lands between arming and the next tick cannot start a
  follow-up run.
- A follow-up start that an operator interrupts is no longer reported as a queue
  failure: `runQueueContinuations` stays quiet when the queue session already
  ended, and the interrupted start keeps the operator's newer stage instead of
  overwriting it with `failed`.
- Assert the takeover contract in the queue-continuation lifecycle test: after
  an operator exec takeover, no third `takt run` is logged.

## 0.8.0 - 2026-09-22

- Refresh the runner skill project-setup example and recovery docs to use
  `pi-takt-marionette` naming and `/takt:start` instead of the removed
  `takt_start` tool reference.
- Sync the docs with shipped behavior: the widget example now matches the
  compact session rows (no synthetic progress bar), failed rows no longer
  promise an error snippet, `🔭 … observed (not bridge-owned)` is explained,
  the start/stop section no longer promises raw terminal output in the default
  widget, a manually stopped session is scoped to the widget rather than to
  history, `/takt:profile:list` is listed, and `TAKT_QUEUE_AUTO_CONTINUE_MAX`
  plus the on-disk registry location are documented.
- Attribute the ASCII workflow progress line to the `/takt:status` overlay in
  `docs/usage.md` and `docs/architecture.md` instead of project cards, and drop
  the removed external "status card" from the architecture boundaries.
- Document the automated release path in `docs/release.md` and
  `CONTRIBUTING.md`: bump `package.json` / `package-lock.json` on the release
  PR, and the `main` push creates the tag and publishes through Trusted
  Publishing.
- Refresh `ROADMAP.md` to the shipped 0.7.0 scope plus the remaining PTY,
  NDJSON-detail, and external-attach work.
- Add the missing `0.3.7` and `0.6.3` sections and the `0.7.0` background-poll
  log-tail cache entry so every release tag has a CHANGELOG entry.

## 0.7.0 - 2026-09-12

- Cache unchanged run JSONL tail reads on background polls. State polling
  re-read the same 64 KiB tail on every refresh even when the file had not
  changed; parsed tails are now cached by path, mtime, and size, and repeated
  terminal-render allocations are avoided.
- Re-attach to a live TAKT broker during the periodic refresh instead of only
  at extension startup. A run started through a replaced runtime, or one that
  survived a reload, kept executing with an empty widget and an unreadable
  screen until Pi restarted; the bridge now adopts the broker descriptor, the
  control state, and the replayed screen on the next refresh.
- Recover from a killed or crashed `takt run` without manual metadata surgery.
  `takt_enqueue_task` no longer treats a `running` record whose recorded owner
  pid is gone as active, so a dead run stops blocking later enqueues for the
  same branch. Records without a usable pid stay active.
- `takt_stop` resolves its project from an explicit profile, the bridge-owned
  running project, or (with `forceObserved`) the project that owns stale
  metadata, so forced reconciliation is reachable when nothing is bridge-owned.
  Without `forceObserved` it still never touches an external live pid.
- "Do not start a duplicate" refusals now separate a live external run (names
  the pid and says to stop it in the terminal or process that started it, since
  `takt_stop` only owns bridge-started PTYs) from orphaned metadata (names
  `forceObserved: true`), and stale-but-recent unaccounted `running` metadata is
  the only unknown state that blocks. Quiet orphaned metadata ages out instead
  of pinning a project to `unknown` forever: only the timestamps of active runs
  keep that record fresh.
- Session snapshots carry explicit ownership: a finished bridge PTY no longer
  masks a fresh observed `running` run as `completed`, and a terminal bridge
  stage no longer masks a live observed run either. `takt_read_screen` reports
  `ownership`, `observedRun`, and `observedRunning`, and the live widget marks
  an active run the bridge does not own with `🔭 observed (not bridge-owned)`.
- Re-attaching to a surviving broker keeps the control stage it restores, so a
  manual-GO session that outlived a replaced runtime still accepts
  `takt_submit_go` instead of being downgraded to a plain `running` stage.
- The owner-liveness probe treats `EPERM` and other probe failures as "still
  alive" and only reclaims a `running` record on `ESRCH`, so an owner owned by
  another user is never mistaken for a dead one.
- Document the recovery order (force-observed stop, startup reconciliation,
  re-enqueue) in `docs/usage.md` and the ownership model in
  `docs/architecture.md`.
- Drain the TAKT task queue without a manual restart. `takt run` claims pending
  tasks only at startup, so tasks enqueued while a run was active waited for the
  next `takt_run_pending`. After a bridge-owned queue run exits successfully and
  pending tasks remain, the bridge now starts the next `takt run` automatically
  and reports `follow-up run N/max` per start. The chain stops on a stopped,
  aborted, or non-zero run and reports how many follow-up runs it performed;
  `TAKT_QUEUE_AUTO_CONTINUE_MAX` caps the chain (default 20, `0` disables).
  `takt_stop` resets the continuation budget, and `takt exec` sessions never
  chain.
  The queue session also ends when the queue drains: a later status read, exec,
  or workflow run cannot start a `takt run` on its own, and a failed task-list
  read preserves the spent budget instead of resetting it. A malformed
  `TAKT_QUEUE_AUTO_CONTINUE_MAX` (for example `7tasks`) falls back to the
  default instead of being partially parsed. The queue session and its spent
  budget travel in the broker control state, so a Pi reload keeps draining the
  run the broker is still holding, and starting a `takt exec`, workflow, or
  resume ends the queue session instead of leaving it armed.

## 0.6.4 - 2026-09-05

- Silence the headless xterm screen's parser logs so stray PTY control bytes
  (for example a DEL byte after gray progress styling) no longer dump
  `xterm.js: Parsing error: ...` parser state into the Pi TUI.

## 0.6.3 - 2026-09-04

- Document the TAKT exec failure playbook in the runner skill: stale
  `persona_sessions.json` reset, `:thinking` suffix separation into
  `provider_options.pi.thinkingLevel`, offline-catalog model merge via
  `~/.pi/agent/models.json` mirrored from `models-store.json`, and the
  `/go`-rejection retry rule.
- Require the task planner to embed issue/PR title, body, and acceptance
  criteria verbatim when the source is a bare URL and the project sets
  `auto_fetch: false`.

## 0.6.2 - 2026-09-04

- Add Pi model-route preflight guidance for separating TAKT's executor provider
  from Pi's fully qualified model route, verifying embedded model availability,
  and rejecting stale widget/start acknowledgements as run evidence.
- Clarify safe setup, queue, run, recovery, and model-selection boundaries for
  the bundled TAKT Marionette skills.

## 0.6.1 - 2026-09-02

- Hide non-running session history after three days without activity from
  selectors and retained widget rows, without deleting `.takt` task or run
  metadata. Running, pending, and blocked work remains visible.
- Fix macOS mode cycling when `Ctrl+Option+T` arrives as raw terminal input,
  and recognize modifier-bearing Fn+F6 encodings.

## 0.6.0 - 2026-09-01

- Add a platform keyboard adapter for dual-input mode. `F6` remains the
  portable primary shortcut; macOS shows `F6 / Fn+F6` and `Ctrl+Option+T`,
  while Windows keeps `Ctrl+Alt+T` unchanged.
- Repair macOS `node-pty` `spawn-helper` permissions at runtime and resolve
  hoisted npm layouts, removing the need for manual chmod before starting a
  bridge-owned TAKT PTY.
- Add `F6` as a portable TAKT input-mode shortcut, including interception while
  TAKT owns terminal focus (`Fn+F6` on Macs configured for media keys).
- Add `takt_run_workflow` for exact builtin or project workflow execution in a
  bridge-owned PTY, including provider/model, temporary Pi extensions,
  repository, native `--pr` review context, and regular/draft PR options.
- Keep broker-owned TAKT PTYs alive across Pi `/reload`, then reconnect to the
  same PID and replay the bounded transcript so raw screen inspection and input
  continue in the replacement extension runtime.

## 0.5.1 - 2026-08-31

- **`/takt:status` log details**: the diagnostic overlay now reads the latest
  run JSONL log tail (64 KiB, bounded) and shows a compact `log details`
  section with recent step, phase, worker progress, and a sanitized error
  excerpt when available. Missing or malformed logs surface short
  `no logs` / `unavailable` reasons instead of breaking the overlay.
  The live widget and `takt_read_screen` stay summary-only.

## 0.5.0 - 2026-08-29

- **Width-aware name elision**: long project folder names, workflow names,
  and step names in the live widget are now elided as `head…tail` instead of
  being sliced off at the right edge. The elapsed timer (`⏱`) and completion
  duration are always fully visible — the row reserves their width first and
  only then shares the remaining space across names by priority
  (label > workflow > step). CJK and wide emoji are measured by display
  column, so rows stay inside the widget width.
- The compact workflow widget elides task and step names under the same
  budget rule.

## 0.4.0 - 2026-08-29

- **Run outcome retention**: a finished TAKT run's `✅ 完了` / `🔴 ❌ 失敗`
  row now stays visible in the session-owned live widget until the project's
  next run starts or the Pi session ends, instead of disappearing the moment
  the run finishes.
- Run completion notifications now carry the outcome: `✅ TAKT <label>
  finished.` (info) or `🔴 TAKT <label> failed (exit N).` (error).
- A manually stopped session hides immediately and is never rendered as ✅.

## 0.3.7 - 2026-08-29

- Allow explicit per-task PR delivery: the enqueue path now takes an explicit
  worktree choice and PR mode (`none`, `regular`, or `draft`), persists
  `worktree` / `auto_pr` / `draft_pr` on the pending task, and verifies those
  fields after writing. Regular and draft PRs require an isolated worktree.

## 0.3.6 - 2026-08-28

- `takt_resume_run` no longer reports a successful resume when TAKT picks a
  stale run whose workflow is missing (`Workflow "..." not found for direct
  run "..."`). It now fails with the failing line and a recovery hint (queued
  tasks are recovered with `takt run`) instead of pretending to continue.
- `TAKT status check failed for <profile>` errors now include the underlying
  cause (for example an invalid `.takt/tasks.yaml`) instead of the bare label.

## 0.3.5 - 2026-08-26

- Replace ACP task enqueue with direct, lock-protected writes to
  `.takt/tasks.yaml` and per-task `order.md`. The bridge preserves the exact
  task body, stores workflow/branch/worktree metadata, verifies the persisted
  pending record, and keeps execution behind the existing explicit run gate.

## 0.3.4 - 2026-08-24

- Split the pre-execution TAKT route into dedicated internal Skills for intake,
  project setup, workflow selection, enqueue verification, and the final run
  intent gate. `takt-pi-next-step` now hands off to the exact unmet preflight
  boundary and stops before execution without explicit user intent.

## 0.3.3 - 2026-08-24

- Add the `takt-pi-next-step` Skill, an ask-matt-style navigator that inspects
  target, setup, catalog, queue, run, and recovery state, then routes to one
  concrete next action without bypassing workflow selection or explicit run
  intent.

## 0.3.2 - 2026-08-24

- Add an effective TAKT standalone workflow catalog for project, user-global,
  and builtin workflows. Every fresh route can inspect category/search data;
  builtin enable/ignore settings and source precedence are respected, callable
  and internal helpers are excluded, and catalog failures fail closed.
- Require `workflow: <id>` in queued task bodies and verify the workflow
  reported by ACP. Add `takt_run_pending` for explicit all-pending `takt run`
  execution through the shared PTY/widget lifecycle; keep `takt exec` as an
  explicit instant/interactive path. Builtin workflow rows now show `· builtin`
  instead of the misleading `(default)` label.
- Render raw TAKT screens from the current viewport origin: normal-buffer
  scrollback no longer hides the latest reply behind stale top-of-scrollback
  lines in the live widget, `/takt:live`, and `takt_read_screen`.
- Make `takt` mode a real fullscreen focused terminal: entering it pins one
  bridge-owned running session automatically (or asks which one to pin when
  several run) and shows its raw PTY full-screen while exclusively owning
  human input — `Esc` returns to Pi, `Ctrl+C` forwards unchanged,
  `Ctrl+Alt+T` keeps cycling modes, and dimension changes resize the pinned
  PTY. The pinned view closes idempotently on runner exit, stop, reload, or
  shutdown and never re-targets input to another session.
- Add multi-session navigation inside focus: `Ctrl+Alt+↑/↓` move to the
  previous/next running session with wraparound, each switch updates display
  and input destination atomically with an `old → new` notification, and
  `/takt:session previous|next` provides the same transition as a command
  fallback for terminals that swallow modifier-arrow shortcuts.

## 0.3.1 - 2026-08-22

- Add the pi-takt-marionette mascot icon to the README and package assets:
  a cute `π` puppeteer controls a `TAKT` marionette with three precisely
  anchored strings.
- Include `assets/` in the published package files.

## 0.3.0 - 2026-08-22

- Add `/takt:lang`-style language switching: `/takt:lang [en|ja]` toggles or
  sets the widget UI language per session; English stays the default and the
  input line, header counts, and session-row states are all localized.
- Make the widget self-explanatory at a glance: the input line speaks without
  jargon ("⌨️ You are typing in Pi", "🤖 Autopilot on — Pi watches TAKT"),
  the header reads `N sessions · X running · Y done` instead of the
  marionette-string metaphor, auto-generated exec workflow names are dropped
  from rows entirely (the elapsed clock covers timing), and project-defined
  workflow names stay visible.
- Drop the run-level progress meter: rows keep discrete step position and worker completion only.
- Make TAKT sessions the top-priority entries in the editor's `@` completion:
  matching session labels lead the list with built-in file/path mentions
  underneath, instead of showing one or the other.
- Let `@<session> <verb>` run session actions without a slash command:
  `@playground2 stop|inspect|tasks|flush|status|live|talk <text>` are caught by
  an input router and handled locally; the message never reaches the agent.
- Extend the editor's `@` mention to include running TAKT sessions: type `@`
  and session labels complete alongside file mentions (built-in path completion
  is preserved); the inserted `@<label>` pairs with `/takt:ask`.
- Add `/takt:ask [@label] <message>` conversational routing and make
  `/takt:inspect` actionable: `t` talks to the selected session, `s` stops it,
  `l` lists/edits its queued tasks (reset to pending or delete).
- Make TAKT sessions the top-priority entries in the editor's `@` completion:
  matching session labels lead the list with built-in file/path mentions
  underneath, instead of showing one or the other.
- Let `@<session> <verb>` run session actions without a slash command:
  `@playground2 stop|inspect|tasks|flush|status|live|talk <text>` are caught by
  an input router and handled locally; the message never reaches the agent.
- Extend the editor's `@` mention to include running TAKT sessions: typing `@`
  completes session labels alongside the built-in file mention (path
  completion stays intact); the inserted `@<label>` pairs with `/takt:ask`.
- Add `/takt:ask [@label] <message>` for @-routed conversational input, and
  make `/takt:inspect` actionable: `t` talks to the selected session, `s`
  stops it, `l` lists/edits its queued tasks (reset to pending or delete).
- Add `/takt:inspect`, a live session inspector: arrow through running
  sessions, see what each is doing right now (step, workers, elapsed,
  heartbeat, queued depth), and Enter to peek its raw screen.
- Keep `Ctrl+Alt+T` working while takt focus owns the terminal: the raw-input
  interceptor recognizes the shortcut encoding, cycles the mode locally, and
  forwards every other byte unchanged.
- Queue input typed while a workflow is executing instead of dropping it: rows
  show `⏳q<N>`, the buffer flushes automatically when the session is ready
  or via `/takt:flush`, and destructive lines are held back for confirmation.
- Add an activity heartbeat and live elapsed clock to active rows: spinner
  speed follows real TAKT output (fast when writing, slowing when quiet,
  ⚠️ after ~30s of silence), and rows tick a `⏱ mm:ss` timer from run start.
- Cap workflow names in session rows to 22 characters so auto-generated exec
  slugs no longer truncate the rest of the line.
- Rename the package and repository to `pi-takt-marionette` (npm was never
  published under the old name; GitHub redirects the old URL). Saved profiles
  and registered projects keep using the stable `pi-takt-bridge` config
  directory, so existing setups keep working.
- Redesign the stacked live widget as a marionette-style session list: one row
  per session-owned TAKT process with a rotating braille spinner while actively
  operated, emoji status (🟢 running, ⏳ starting/waiting, ✅ done with duration,
  🔴 failed with an error snippet, ⚠️ stale), and a `🎭 TAKT · N strings`
  header. Raw PTY output is no longer shown by default; `/takt:live [path]` now
  opens an Esc-closable raw-screen peek overlay, and the new `/takt:sessions`
  lists every known session with status before picking one to peek.
- Make the stacked live widget a session-owned view: it renders only TAKT
  processes launched from the current Pi session. TAKT activity started in
  other terminals or other Pi sessions no longer mounts or populates the widget;
  inspect it explicitly with `/takt:status [path]` or `takt_read_screen`.
- Add `/takt:models [workflow]`: pick a Pi model per workflow step through
  type-to-filter dialogs and merge the result into the project's
  `.takt/runtime.yaml` as runtime-v1 profiles plus `<workflow>/<step>`
  targets. Model candidates come from `pi --list-models`, so auth-configured
  extension providers appear automatically; steps may also inherit the global
  default.
- Mark workflows resolved from TAKT's built-in set with a `(default)` suffix in
  the `flow` progress line (for example `flow dual (default)`), using the
  workflow bundle manifest's opaque ref source layer; project-defined and
  legacy manifests without an opaque ref stay unmarked.
- Fix macOS CI/`node-pty` startups that failed with `posix_spawnp failed`
  because the published `spawn-helper` binaries are mode `0644`; chmod them
  `0755` via root `postinstall` and an explicit CI step.
- Teach the TAKT Pi skills to ask once when a project has multiple matching
  workflows and the lane is still ambiguous (for example DTM Cursor
  `plan-verify` vs `plan-verify-grok`), while keeping explicit user/lane
  choices and resume/recovery paths silent.
- Make the TAKT Pi Orchestrator automatically bootstrap exact current or
  explicitly targeted projects before planning, execution, and recovery,
  carrying the returned profile forward instead of falling back to `pi-docs`,
  and route DTM Cursor work through its Devin SWE workflow.
- Discover persistent TAKT run metadata inside registered project worktree
  clones, so externally started worktree tasks remain visible in the stacked
  project widget without polling or locking the task queue.
- Prefer an active registered project over an idle current folder when reading
  external TAKT status through `takt_read_screen`.
- Fix a macOS PTY race where a clean, fast TAKT exit could arrive before the
  final `/go` acknowledgement was parsed, causing a successful submission to
  be reported as failed.
- Terminate ACP descendants through a dedicated POSIX process group and always
  clean up the owned child when ACP cancellation fails or times out.
- Add macOS CI coverage and document native `node-pty` and GUI-launched Pi
  `PATH` requirements.

## 0.2.0 - 2026-08-15

- Add `goMode: "manual"` and `takt_submit_go` so task clarification can finish
  without any automatic `/go`; send GO commands as raw text + Enter instead of
  bracketed paste.
- Add bridge-native checkpoint recovery with `takt_resume_run`, explicit
  provider/model routing, and automatic `Requeue` selection without clearing
  or replaying the task body.
- Wait for a fresh post-clarification `Assistant>` prompt before `/go`, then
  verify acknowledgement instead of relying on a fixed delay.
- Reconcile bridge-owned stops and explicitly forced stale/unknown metadata to
  `aborted` atomically while preserving checkpoint fields; external live PIDs
  remain read-only.
- Report terminal workflow state as `status: completed` / `running: false`
  even when the bridge still owns TAKT's long-lived interactive PTY; expose
  that transport detail separately as `ptyRunning`.
- Show the active workflow's current step and phase as a compact ASCII progress
  bar, using the immutable run workflow bundle with a bridge-stage fallback
  while metadata is still being created.
- Keep the background project-stack refresh on persistent run metadata instead
  of invoking `takt list`; queue reconciliation remains available on demand
  through diagnostics and malformed task queues no longer spam Pi warnings.
- Aggregate repeated unexpected background refresh failures into one warning
  plus an `xN` status count, resetting after recovery.
- Hide quiet external pending/blocked/failed/stale cards after 30 minutes and
  show all queue counts, without deleting TAKT task or run data.
- Add `takt_enqueue_task` and the `takt-pi-task-planner` Skill for a confirmed
  Pi-side planning → ACP queue flow that does not start execution.
- Add `takt-pi-orchestrator` as the TAKT front door for intake, setup, and
  routing to the planner or runner Skills.
- Clear the stacked live widget when a bridge-owned TAKT process exits or is
  stopped; final lifecycle diagnostics remain available through status tools.
- Clear the live widget when a bridge-tracked interactive exec run completes
  before its long-lived `takt exec` prompt process exits; ignore historical
completed runs and PTY silence as completion signals.
- Show only the current project as a compact preparing card when startup has
  no active TAKT counts, instead of retaining multiple idle project panels.
- Add `takt_project_setup` and `/takt:project:init` to create project-local
  `.takt` scaffolding, copy one selected global exec preset without copying
  runtime state, and register a reusable project profile idempotently.
- Ignore removed folders when loading the project registry so stale entries do
  not prevent a fresh runtime from starting.
- Add `takt_stop` and `takt_set_mode` tools so agents can recover without
  shell `taskkill` or manual `/takt:stop` / mode commands.
- Add `replace` to `takt_exec_prompt` (default true) to reconcile, stop, wait,
  dispose, and replace a running bridge-owned session before clear/exec/submit;
  `replace: true` always performs the clear step.
- Reconcile natural PTY exits and expose `live`, `stale`, `completed`, or
  `unknown` status with PID, stage, and last exit diagnostics; completed/stale
  state no longer blocks the next bridge-owned exec.
- Keep clear-session failures bounded and clean up their bridge-owned PTY before
  returning the timeout or exit error.
- Add fresh-runtime contract and natural-exit regression coverage for the five
  Pi tools and controller lifecycle.
- Track exec stages (`clearing` -> `waiting_prompt` -> `pasting` -> `sending_go` ->
  `running`, `completed`, plus stop/fail states) in tool updates,
  `takt_read_screen`, and the stacked widget header.
- Overlay a truncated prompt preview during `pasting` / `sending_go` so long
  issue bodies do not look like a frozen widget.
- Keep the bridge-owned live widget repainting at a short interval while a PTY
  is active, so in-place TAKT output remains visible even when host-side screen
  events are coalesced.
- Switch to `pi-auto` automatically after a successful `takt_exec_prompt`
  submit; abort/failure paths always stop the child PTY before returning.
- Update `takt-pi-runner` Skill for replace/stop recovery and concise prompts.
- Add ACP-first TAKT task enqueueing.
- Add worktree-safe `takt run` PTY process control.
- Add stacked live ANSI terminal widgets for multiple project folders.
- Add explicit `takt clear` before fresh exec when requested.
- Add fresh `takt exec` PTY launch and explicit multiline input sending.
- Add persistent named project profiles for path-free repeated commands.
- Add bundled `takt-pi-runner` Skill and `takt_exec_prompt` tool for exact
  issue-body → `/go` submission through the Pi PTY widget.
- Clamp every live-panel line to Pi's current terminal width so narrow
  terminals do not crash during rendering.
- Wait for the live `Assistant>` prompt before pasting, then send `/go`
  after a short settle instead of a 600s assistant-response wait.
- Stop the bridge-owned TAKT PTY when `takt_exec_prompt` fails mid-submit
  so orphan processes do not block retries.
- Add dual input modes cycled by `Ctrl+Alt+T` / `/takt:mode`:
  `pi` (default), `takt` (direct PTY focus), and `pi-auto`.
- Add `takt_read_screen` and `takt_send_input` tools for pi-auto follow-ups,
  with confirmation for destructive auto input.
- Detect external project activity through `.takt` state with status-only cards.
- Keep the queue/run reconciliation overlay as an optional diagnostic view.
