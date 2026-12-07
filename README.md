# pi-takt-marionette

[![CI](https://github.com/eiei114/pi-takt-marionette/actions/workflows/ci.yml/badge.svg)](https://github.com/eiei114/pi-takt-marionette/actions/workflows/ci.yml)
[![Publish](https://github.com/eiei114/pi-takt-marionette/actions/workflows/publish.yml/badge.svg)](https://github.com/eiei114/pi-takt-marionette/actions/workflows/publish.yml)
[![npm version](https://img.shields.io/npm/v/pi-takt-marionette)](https://www.npmjs.com/package/pi-takt-marionette)
[![npm downloads](https://img.shields.io/npm/dw/pi-takt-marionette)](https://www.npmjs.com/package/pi-takt-marionette)
[![License: MIT](https://img.shields.io/github/license/eiei114/pi-takt-marionette)](https://github.com/eiei114/pi-takt-marionette/blob/main/LICENSE)
![Pi Package](https://img.shields.io/badge/Pi-Package-blue)
[![Trusted Publishing](https://img.shields.io/badge/npm-Trusted%20Publishing-blue.svg)](docs/release.md)

<p align="center">
  <img src="assets/icon-pi-takt.png" alt="pi-takt-marionette icon" width="320">
</p>

> Run and monitor [TAKT](https://github.com/eiei114/takt) projects in stacked
> live terminal widgets inside the Pi TUI.

## What this is

pi-takt-marionette is a Pi extension package that turns a Pi session into a
control room for TAKT. It queues work by writing TAKT's own pending-task files,
runs the public `takt` CLI inside real PTYs, and shows what each run is doing in
a stacked live widget above the Pi editor, with an explicit raw-screen peek when
you want the terminal itself.

It ships three surfaces: `/takt` slash commands for you, `takt_*` tools plus
bundled Agent Skills for Pi, and a detached PTY broker that keeps bridge-owned
runs alive across a Pi `/reload`.

## Features

- Session-owned stacked live widget: one compact row per TAKT process this Pi
  session launched, most active first, showing step position, parallel worker
  completion, elapsed clock, and queued-input counts instead of a synthetic
  progress bar.
- Real screen decoding: bridge-owned PTY output passes through an
  xterm-compatible headless buffer, so in-progress output, ANSI control
  sequences, and prompts render as a screen in `takt` focus mode and raw peeks.
- Detached PTY broker: `/reload` reconnects to the same PID and replays the
  bounded transcript; an ownerless live broker self-stops after a bounded
  reconnect lease.
- Direct enqueue with verification: `.takt/tasks.yaml` plus per-task `order.md`,
  with the persisted workflow, worktree, and PR mode fields checked after the
  write. An unverified task is blocked from execution.
- Explicit workflow selection from TAKT's effective standalone catalog
  (project > user-global > builtin), fail-closed on catalog errors.
- Queue auto-continue: a successful bridge-owned `takt run` starts the next one
  while pending tasks remain, capped by `TAKT_QUEUE_AUTO_CONTINUE_MAX`.
- Dual input modes `pi` → `takt` → `pi-auto`, cycled with `F6` (macOS `Fn+F6`)
  or the compatibility shortcut `Ctrl+Alt+T` (macOS `Ctrl+Option+T`), plus
  `Ctrl+Alt+↑/↓` to move between running sessions.
- Input typed while a workflow executes is queued and flushed automatically or
  with `/takt:flush`.
- Registered folders and named profiles, so every command accepts a short alias
  instead of a path.
- Diagnostics: the `/takt:status` overlay with an ASCII progress line (workflow
  steps, or the bridge ladder while a PTY is still preparing) and bounded NDJSON
  log details, and `takt_read_screen` for agents.
- English or Japanese widget language via `/takt:lang`.
- macOS PTY readiness: repairs `node-pty` `spawn-helper` permissions during
  install and again before a broker-owned PTY starts.

## Status

This is an early MVP. It writes TAKT pending task files directly for enqueueing
and runs public TAKT CLI commands inside real PTYs; it does not import TAKT
private modules. The default stacked widget stays summary-only, and final
diagnostics remain available through `/takt:status` and `takt_read_screen`.

Bridge-owned PTYs run in a detached local broker. Pi `/reload` disconnects only
the extension client; the replacement extension reconnects to the same PID and
replays the bounded terminal transcript. A real Pi shutdown still stops the
owned process and broker. Broker discovery uses a mode-0700 per-user runtime
directory plus an authenticated mode-0600 descriptor/socket. PTYs started
outside Marionette remain metadata-only: they stay visible to diagnostics as
observed runs and are never writable, stopped, or adopted.

## Prerequisites

- Node.js 20 or later
- Pi installed with the `@earendil-works/pi-coding-agent` SDK; the version
  pinned in `package.json` dev dependencies is the one this package is tested
  against
- TAKT 0.61 or later installed as the `takt` command
- A configured TAKT provider/model
- On macOS, `node-pty` may need Xcode Command Line Tools when a matching
  native prebuild is unavailable (`xcode-select --install`). Fresh installs
  also need executable `spawn-helper` bits; this package repairs them during
  install and again before a broker-owned PTY starts (otherwise macOS can fail
  with `posix_spawnp failed`).

## Install

Install from GitHub to get the version and commands documented here:

```sh
pi install git:github.com/eiei114/pi-takt-marionette
```

The npm package is released separately and may lag behind the repository, so
the commands and options documented below describe the GitHub source. If you
installed a published version, read the README that shipped inside it before
comparing commands.

For local development, clone the repository and load the package root so Pi
picks up bundled extensions and skills from `package.json`:

```sh
git clone https://github.com/eiei114/pi-takt-marionette.git
cd pi-takt-marionette
npm ci
pi -e .
```

## Quick start

1. Install the package, then start Pi in a folder that already has a `.takt`
   directory, or register one with `/takt:project [path]`.
2. Run `/takt` to open the stacked live widget.
3. Queue work: ask Pi and the bundled `takt-pi-orchestrator` Skill resolves the
   target, shows the selectable workflows, and writes the pending task, or run
   `/takt:enqueue [path]` to pick the worktree and PR delivery mode yourself.
4. Start the queue with `/takt:start [path]` (or ask Pi to run it). One
   bridge-owned `takt run` covers all pending tasks.
5. Watch the row, peek the raw screen with `/takt:live [path]`, or press `F6`
   to move keyboard focus into the TAKT session. `Esc` returns to Pi.
6. Use `/takt:status` for diagnostics and `/takt:stop [path]` to interrupt a run
   this Pi session started.

## Commands

| Command | Purpose |
|---|---|
| `/takt` | Start or attach to the live TAKT widget |
| `/takt:live [path]` | Peek a session's raw TAKT screen (Esc closes) |
| `/takt:sessions` | List TAKT sessions with status and pick one to peek |
| `/takt:ask [@label] <msg>` | Talk to a TAKT session, routed by @mention |
| `/takt:inspect` | Live session inspector: ↑/↓ pick a session, see its state, Enter peeks raw screen |
| `/takt:flush [path]` | Send queued input lines to the running TAKT session |
| `/takt:lang [en|ja]` | Switch widget language for this session (no argument toggles) |
| `/takt:enqueue [path]` | Add a task after choosing worktree and PR delivery mode |
| `/takt:project [path]` | Register another repo/folder for detection and stacked display |
| `/takt:project:init [profile]` | Create project-local `.takt` scaffolding and register a profile |
| `/takt:project:remove [path]` | Stop watching a registered folder |
| `/takt:profile:add [name]` | Save a named folder and optional exec preset once |
| `/takt:profile [name]` | List saved project profiles |
| `/takt:profile:list` | Same as `/takt:profile` |
| `/takt:profile:remove [name]` | Remove a saved project profile |
| `/takt:models [workflow]` | Pick per-step Pi models for a TAKT workflow into `.takt/runtime.yaml` |
| `/takt:start [path]` | Confirm and start pending tasks in the selected folder |
| `/takt:clear [path]` | Clear the selected project's previous TAKT exec session |
| `/takt:exec [path]` | Start a fresh interactive `takt exec` PTY in a selected folder |
| `/takt:send [path]` | Paste multiline input into a bridge-owned interactive TAKT session |
| `/takt:mode [pi\|takt\|pi-auto]` | Cycle or set dual-input mode (`F6`; macOS `Fn+F6`, compatibility `Ctrl+Option+T`) |
| `/takt:session previous\|next` | Switch fullscreen focus to the previous/next running session (same ordering as `Ctrl+Alt+↑/↓`) |
| `/takt:stop [path]` | Confirm and interrupt a TAKT process started by Pi |
| `/takt:status` | Open the optional diagnostic state overlay (includes bounded NDJSON log details when run logs exist) |

The bundled `takt-pi-orchestrator` Skill is the front door for TAKT requests. The
`takt-pi-next-step` Skill is the ask-matt-style navigator for "what next?"
requests: it inspects the current target/session/queue state, names one
concrete next action, and hands off to the owning Skill. It
uses dedicated preflight phase Skills for intake, project setup, workflow
selection, enqueue verification, and the final run-intent gate. These phases
cover everything up to execution; none starts `takt run` without explicit user
intent. The orchestrator prepares the exact project, reads TAKT's effective
standalone workflow catalog
(project > user-global > builtin), and shows a category/search workflow choice
on every fresh route. Builtin enable/ignore settings are respected; callable
and internal helpers are excluded. Catalog failure is fail-closed: no silent
`default` fallback.

The normal route is **workflow selection → Pi-side planning → direct task-file enqueue →
explicit queue/run**. `takt_enqueue_task` requires the exact `workflow: <id>`
line plus explicit `worktree` and PR mode (`none`, `regular`, or `draft`)
choices. It writes `.takt/tasks.yaml` and the task's `order.md`, then verifies
the persisted workflow and delivery fields. A post-write verification failure
leaves the pending task for inspection as unverified and blocks execution. The
planner never runs a task. After the user explicitly asks to execute,
`takt_run_pending` starts one bridge-owned PTY for all pending tasks through
public `takt run`; `/takt:start` uses the same run-controller/widget lifecycle
with its interactive confirmation. While that run exits successfully and
pending tasks remain, the bridge starts the next `takt run` automatically
(queue auto-continue, capped by `TAKT_QUEUE_AUTO_CONTINUE_MAX`); see
[`docs/usage.md`](docs/usage.md#queue-auto-continue).

The bundled `takt-pi-runner` Agent Skill uses `takt_run_pending` for normal
implementation. `takt_exec_prompt` remains an explicit instant/interactive
`takt exec` path only. `takt_stop`, `takt_resume_run`, and `takt_set_mode` remain
available for recovery. Raw output stays in the stacked Pi widget.
`takt_resume_run` continues a checkpoint through TAKT's `Requeue` action with
an explicit provider/model and does not clear or replay the task.
`takt_read_screen` reports
`live`, `stale`, `completed`, or `unknown` with PID, stage, and last exit when
available. If a fresh Pi runtime is missing one of these tools or the named
profile does not resolve to the requested cwd, the skill reports the exact
reload/package or profile/cwd mismatch instead of guessing a path.

Exact builtin or project workflows use `takt_run_workflow`. The tool forwards
the workflow, task or native PR number, provider/model, repository, and PR
options as discrete TAKT CLI arguments while retaining bridge-owned PTY output.
`prNumber` maps to TAKT's `--pr` input so review comments, base/head refs, and
the existing PR branch remain structured execution context. Optional Pi
extensions are injected into that child run only and do not modify Pi settings.

For Pi execution, keep the two provider layers separate: pass `pi` as TAKT's
`provider`, and pass a fully qualified Pi route as `model`, such as
`opencode-go/muse-spark-1.3-contributor`. On TAKT releases that support the
older global syntax, append the thinking level to the model reference:
`opencode-go/muse-spark-1.3-contributor:xhigh`. The suffix is a thinking-level
selector, not another model or provider option; verify the selected TAKT
release supports it before use.

`pi --list-models` is candidate evidence only. The embedded TAKT runtime may
use a shipped catalog and `models.json` rather than Pi's persisted
`models-store.json`, so a listed model can still fail with `Pi model ... was not
found`. Run the Pi model preflight before queueing or launching, preserve the
exact target profile/cwd, and inspect target-scoped `.takt/runs/*/meta.json`
after launch. A stale widget row or a successful PTY-start acknowledgement is
not proof that the requested run or model is active. Do not create
`.takt/runtime.yaml` or mutate global model settings as a blind workaround.

For approval-gated execution, pass `goMode: "manual"`. The bridge submits the
task, waits for TAKT to return to a fresh `Assistant>` prompt, and returns with
`awaitingGo: true` without sending `/go`. After reviewing the live screen, call
`takt_submit_go`. The explicit GO tool sends raw `/go` + Enter, avoiding
bracketed-paste control bytes.

For a new target, the skill first uses `takt_project_setup` when available. It
creates project-local `.takt/exec/presets` and `.takt/workflows`, registers the
project/profile, and copies only the selected exec preset from the global TAKT
directory when the project does not already have it. Runtime state, tasks,
runs, sessions, logs, and credentials are never copied. Setup is idempotent;
`overwrite` is required to move an existing profile to another folder.

After a session is live, dual input modes let you keep talking to TAKT without
leaving Pi:

- `pi` (default): editor stays on Pi; use `/takt:send` or tools
- `takt`: fullscreen focus — Pi pins a bridge-owned running session and shows
  its raw PTY in a full-terminal view while your keys go only to that session.
  With one running session it pins automatically; with several, pick one first
  (current cwd is highlighted but Enter still confirms). `Esc` returns to Pi,
  `Ctrl+C` reaches TAKT unchanged, and `F6` (macOS `Fn+F6`) or the
  compatibility shortcut (`Ctrl+Alt+T`, macOS `Ctrl+Option+T`) cycles modes
  (intercepted before TAKT sees it).
- Input typed programmatically while a workflow is executing is queued
  (`⏳q3` on the row) and flushed automatically when the session is ready, or
  via `/takt:flush`; queued lines stay owned by their original project when
  you switch focus
- `Ctrl+Alt+↑` / `Ctrl+Alt+↓` move to the previous/next running session with
  wraparound; each switch updates the raw display and input destination
  atomically and prints a concise `old → new` note. If your terminal eats
  those shortcuts, `/takt:session previous|next` does the same thing.
- When the pinned session finishes or stops, focus closes and Pi returns to
  `pi` mode — input is never re-targeted to another session automatically.
- `pi-auto`: entered automatically after a successful `takt_exec_prompt`; Pi can
  inspect with `takt_read_screen` and send follow-ups with `takt_send_input`
  (destructive input still confirms)

The current Pi folder plus registered folders are monitored. The stacked live
widget is a session-owned, summary-only view: it renders one compact row per
TAKT process launched from this Pi session, with the most active first —

```
input: ⌨️ You are typing in Pi · TAKT runs beside you · cycle: F6 or /takt:mode
🎭 TAKT · 3 sessions · 1 running · 2 done
⠋ 🟢 repo-a · dual · builtin 🔨 implement 2/3 w1/2 · ⏱ 04:32
✅ repo-b · review · project — done · 12m
```

The heartbeat spinner spins at the speed of real TAKT output: fresh writes
keep it fast, a quiet stretch slows it, and ~30s of silence flags the row with
⚠️ as possibly stuck. Actively operated rows tick a live `⏱ mm:ss` elapsed
clock from run start and add `⏳q<N>` while input is queued. Completed and
failed sessions stop spinning (`✅` done, `🔴 … ❌ failed`; the failure reason
stays in diagnostics rather than in the row). An active run this Pi session does
not own renders as `🔭 … · observed (not bridge-owned)` instead of a heartbeat
dot. Rows show discrete facts only — step position and parallel worker
completion (w2/3) — instead of a synthetic progress bar; the ASCII progress
line belongs to the `/takt:status` overlay. Raw PTY output is never
shown by default: peek it explicitly with `/takt:live [path]` or `/takt:sessions`, or
inspect external runs (other terminals or other Pi sessions) via
`/takt:status [path]` or `takt_read_screen`. Inside `takt` mode the pinned
session's raw screen is the display itself, always showing the latest viewport
after scrollback. This only cleans the Pi display;
it never deletes TAKT tasks or run history automatically. The bridge only stops
PTYs it created, and bounded stop failures are reported instead of retried
indefinitely.

Session selectors (`@` completion, `/takt:live`, `/takt:sessions`, and
`/takt:inspect`) plus retained non-running widget rows show history with latest
activity within three days. Running, pending, and blocked work stays visible.
Older completed, failed, stale, or aborted history is hidden from these
presentation surfaces;
the underlying `.takt` task and run records are never deleted and remain
available through explicit diagnostics.

Default mode keeps Pi focused. Use `F6` (`Fn+F6` on Mac keyboards configured
for media keys), `/takt:mode`, or the compatibility shortcut when you want
direct TAKT focus or Pi-auto follow-ups. macOS validation targets Apple
Terminal and iTerm2; the widget labels the compatibility shortcut as
`Ctrl+Option+T`. Marionette also intercepts the raw macOS terminal encoding at
Pi's input boundary, so the shortcut works when the editor keymap misses it.
Windows keeps `Ctrl+Alt+T` unchanged.
Registered folders and named profiles are saved in the user config directory.
A profile makes a folder path optional for every command:

```text
/takt:profile:add pi-docs
# enter <path-to-takt-project> and pi-docs once
/takt:clear pi-docs
/takt:exec pi-docs
```

Profile names also work with an `@` prefix. An Agent Skill alone cannot change
the child process working directory, so the bridge uses a persistent profile
instead of silently guessing a path.

## Configuration

The bridge uses `takt` from `PATH`. Override the executable name
when needed with `TAKT_COMMAND`. Pi launched from a
macOS GUI, Finder, or a launch agent may not inherit Homebrew, nvm, Volta, or
npm-global paths; use absolute command paths in that case, for example:

```text
TAKT_COMMAND=/opt/homebrew/bin/takt
```

`TAKT_QUEUE_AUTO_CONTINUE_MAX` caps the queue auto-continue chain (default
`20`, `0` disables it). A value that is not a number falls back to the default
instead of being partially parsed.

Registered projects and named profiles are kept outside the repository, in
`projects.json` and `profiles.json` under the user config directory:
`%APPDATA%\pi-takt-bridge` on Windows, `$XDG_CONFIG_HOME` or `~/.config`
followed by `/pi-takt-bridge` on macOS and Linux. The folder name is kept from
before the package rename so saved registrations keep resolving. A registered
folder that is missing when Pi starts is reported with a warning and stays in
`projects.json`, so it returns to the project stack at the next Pi start when
the folder is available again; only `/takt:project:remove` deletes a
registration. Both files are replaced atomically, so an interrupted save cannot
truncate your registrations. An unparseable `projects.json` is reported with
its path at Pi start instead of loading as an empty project stack.

No Pi provider setting is changed by this package.

## Package contents

`package.json` `files` decides what the npm tarball ships:

| Path | Purpose |
|---|---|
| `extensions/index.ts` | Pi extension entrypoint: `/takt` commands, `takt_*` tools, live widget, keyboard adapter |
| `skills/` | Bundled Agent Skills: orchestrator, next-step navigator, runner, planner, and the preflight phases |
| `lib/` | Bridge implementation: state, widget, live panel, focus view, registries, run controller, detached PTY broker |
| `docs/` | `usage.md`, `architecture.md`, `release.md`, and the smoke-isolation verification notes |
| `assets/icon-pi-takt.png` | Package icon |
| `scripts/ensure-node-pty-helpers.mjs` | `postinstall` step that makes the `node-pty` `spawn-helper` binaries executable |
| `README.md`, `LICENSE`, `CHANGELOG.md` | Package entrypoint, MIT license, versioned release notes |

`tests/`, the remaining `scripts/`, `.github/`, and the repository-only markdown
files stay out of the tarball. Run `npm run pack:check` after changing `files`.

## Development

```bash
npm ci
npm run ci
```

`npm run ci` runs `tsc --noEmit`, the `node --test` suites, `npm run smoke:pi`,
`npm pack --dry-run`, and a guard that fails when any workflow references a
long-lived npm token. `smoke:pi` starts a real Pi RPC host against this package
and redirects `APPDATA`/`XDG_CONFIG_HOME`, the temp roots, `TAKT_CONFIG_DIR`,
and `TAKT_COMMAND` into a throwaway root, so it never reads your TAKT project
registry or attaches to a running TAKT session; see
[`docs/verification/pi-sdk-smoke-isolation.md`](docs/verification/pi-sdk-smoke-isolation.md).

Load the local checkout into Pi without installing it:

```bash
pi -e .
```

[`CONTRIBUTING.md`](CONTRIBUTING.md) has the pull-request checklist.

## Release

Releases are an explicit authorized action: merging a version bump runs CI only
and publishes nothing.

`auto-release.yml` is `workflow_dispatch`-only, requires
`release_authorized=true`, and runs in the protected `release` environment whose
branch policy allows only `main`. It tags `v<version>` from `package.json`,
creates the GitHub Release, and dispatches `publish.yml`, which runs the
repository CI and `npm publish --access public` with provenance through npm
Trusted Publishing (OIDC) — never `NPM_TOKEN` or `NODE_AUTH_TOKEN`.
`tests/release-trigger-contract.test.mjs` fails if any barrier is removed.

See [`docs/release.md`](docs/release.md) for the full policy, setup, and skip
conditions.

## Docs

- [`docs/usage.md`](docs/usage.md) — command-by-command usage, Agent Skill
  automation, dual input modes, queue auto-continue, and diagnostics
- [`docs/architecture.md`](docs/architecture.md) — data flow and the boundaries
  the bridge keeps
- [`docs/release.md`](docs/release.md) — Trusted Publishing and the authorized
  release flow
- [`CHANGELOG.md`](CHANGELOG.md) — versioned release notes
- [`ROADMAP.md`](ROADMAP.md) — shipped scope and what is left
- [`CONTEXT.md`](CONTEXT.md) — the domain language used across docs and code

## Security

Pi packages can execute code with your local user permissions. This one also
spawns real PTYs, runs the `takt` CLI on your machine, and keeps a detached
broker process for the runs it owns. Review the package before installing it,
and avoid running untrusted Pi extensions.

Report vulnerabilities through the private channel described in
[`SECURITY.md`](SECURITY.md).

## Links

- npm: https://www.npmjs.com/package/pi-takt-marionette
- GitHub: https://github.com/eiei114/pi-takt-marionette
- Issues: https://github.com/eiei114/pi-takt-marionette/issues
- TAKT: https://github.com/eiei114/takt

## License

MIT — see [`LICENSE`](LICENSE).
