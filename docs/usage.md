# Usage

## Select, queue, and run a task

Normal implementation uses one explicit workflow contract:

1. Start with `takt-pi-orchestrator` and resolve the exact target/profile.
2. Call `takt_workflow_catalog`. It reads effective project > user-global >
   builtin standalone workflows, honors `enable_builtin_workflows` and
   `disabled_builtins`, and returns categories, descriptions, and source.
3. Always show/select one workflow for a fresh route. Explicit workflow
   directives and resume workflows are displayed as locked. Catalog failure is
   fail-closed; never silently choose `default`.
4. Planner produces one task body with an exact `workflow: <id>` line, resolves
   explicit per-task `worktree` and PR mode choices, and asks for confirmation.
5. `takt_enqueue_task` directly writes
   `.takt/tasks.yaml` and the task's `order.md`, then verifies the persisted
   workflow and delivery fields. A post-write verification failure preserves
   the pending task as unverified and blocks execution.
6. After explicit user run intent, call `takt_run_pending` with the named
   profile. It starts public `takt run` for **all pending tasks** in the shared
   PTY/widget lifecycle. `/takt:start` does the same with interactive
   confirmation.

The bridge owns direct task-file persistence with TAKT-compatible locking and
atomic replacement. `takt exec` is separate instant/interactive mode, not the
normal queue/run path.

### Queue auto-continue

`takt run` claims the pending tasks once, at startup. A task enqueued while a run
is active is therefore invisible to that run and would wait in
`.takt/tasks.yaml` until someone starts `takt run` again. The bridge closes that
gap for queue runs:

- when a bridge-owned `takt run` exits **successfully** (exit code `0`) and the
  bridge stage for it is `completed`, with pending tasks still queued, the
  bridge starts the next `takt run` automatically and notifies
  `follow-up run N/max`;
- the chain continues while each run succeeds, up to
  `TAKT_QUEUE_AUTO_CONTINUE_MAX` follow-up runs (default `20`). `0` disables
  automatic continuation;
- a run that is stopped, aborts, or exits non-zero ends the chain silently: no
  follow-up starts, and the queue is handed back to the operator. The
  `automatic continuation stopped after N follow-up run(s)` notification is
  sent instead when the cap stops the chain - either because
  `TAKT_QUEUE_AUTO_CONTINUE_MAX` follow-up runs were already used, or because
  the cap is `0` and pending tasks are left;
- starting a `takt exec`, workflow, or resume ends the queue session before
  the current run is torn down, so an operator takeover cannot be raced by a
  follow-up: those launches never chain a `takt run`, and a reload of Pi keeps
  the queue session (and its spent budget) attached to the broker that is still
  running it;
- when the queue drains (no pending task is left), the queue session ends
  quietly. A later `takt exec` or workflow run never chains a `takt run`;
- `takt_stop` ends the queue session, so the next operator start begins a fresh
  continuation budget;
- `takt exec` sessions never chain; auto-continue belongs to queue runs only.

Use it when several tasks are already queued (or when you keep enqueueing while
one runs) and you want the queue to drain without a manual `takt_run_pending`
between tasks. When it stops, start the queue again with `takt_run_pending`.

For agent-driven work, start with the bundled `takt-pi-orchestrator` Skill. It
asks the minimum TAKT target/intent/setup questions, then routes to
`takt-pi-next-step`, `takt-pi-task-planner`, or `takt-pi-runner`.
`takt-pi-next-step` is the ask-matt-style navigator: it reads current evidence,
names one concrete next action, and hands off to the Skill that owns that
boundary. Its preflight phases are `takt-pi-intake`,
`takt-pi-project-setup`, `takt-pi-workflow-selection`,
`takt-pi-queue-gate`, and `takt-pi-run-gate`. They cover target resolution
through the final execution-intent decision. The planner discusses the goal,
scope, non-goals, acceptance criteria, and validation in Pi, asks for
confirmation, then calls `takt_enqueue_task`. The tool queues and verifies the
finalized body directly and does not start execution. The runner handles
explicit queue/run execution and recovery.

## Start and stop

`/takt:start` asks for confirmation, then starts `takt run` in the selected
project inside a PTY. Pass an absolute folder path to target another registered
or unregistered project, for example `/takt:start C:\\work\\repo`. TAKT owns
task execution and worktree creation. The stacked widget stays summary-only; the
raw TAKT screen (including intermediate output) is shown in `takt` focus mode
and in explicit peeks, and `/takt:status` keeps the diagnostic view.
`/takt:stop [path]` sends Ctrl-C and uses a bounded force-kill fallback when the
child does not exit. A stop timeout is reported as an error; Pi never retries
indefinitely or stops a PTY it did not create.

`/takt:project C:\\work\\repo` registers a folder for recurring detection. The
registry is stored in the user config directory, not in the vault. The current
Pi folder is always included. A registered folder that is missing when Pi
starts is reported with a warning and stays registered, so it returns to the
project stack at the next Pi start when the folder is available again. Saves
replace the registry atomically, so an interrupted save cannot truncate it; an
unparseable `projects.json` is reported with its path at Pi start instead of
loading as an empty project stack.

For a one-shot project bootstrap, use `/takt:project:init [profile]`. It creates
the project-local `.takt/exec/presets/` and `.takt/workflows/` directories,
registers the project, and saves a named profile. The equivalent agent tool is
`takt_project_setup`:

```json
{
  "profile": "pi-takt-marionette",
  "cwd": "C:/work/repo",
  "preset": "pi-docs",
  "copyGlobalPreset": true
}
```

When the selected preset is absent locally, setup copies only that preset from
the global TAKT directory. It does not copy tasks, runs, sessions, logs, or
credentials. Existing local presets are never overwritten, so the operation is
safe to repeat.

### Named project profiles

Use a profile when a project is used repeatedly. Register the path and default
exec preset once:

```text
/takt:profile:add pi-docs
```

Enter `C:\\Users\\Keisu\\Projects\\OSS\\takt` as the folder and `pi-docs` as
the optional preset. Later, the profile name resolves to that folder for all
project-targeting commands:

```text
/takt:clear pi-docs
/takt:exec pi-docs
/takt:send pi-docs
/takt:status pi-docs
```

`/takt:profile` and `/takt:profile:list` list saved profiles and
`/takt:profile:remove pi-docs` removes the alias without removing the watched
project folder. Profile data lives in the user config directory
(`%APPDATA%\pi-takt-bridge` on Windows, `$XDG_CONFIG_HOME` or
`~/.config/pi-takt-bridge` on macOS and Linux); the folder name is kept from
before the package rename so saved registrations keep resolving. The bridge
never searches arbitrary directories or
silently selects a similarly named repository. `@pi-docs` is accepted as an
explicit alias form.

## Agent Skill automation

The package includes `takt-pi-runner` and `to-takt-tasks`. In the
`grill-with-docs → to-spec → to-takt-tasks` route, one Spec is one TAKT
execution group: child tickets remain separate artifacts, but one aggregate
task is enqueued on one branch/worktree. `to-takt-tasks` requires an explicit
per-task worktree choice and PR mode (`none`, `regular`, or `draft`); regular
and draft PRs require an isolated worktree. The bridge persists and verifies
the selected `auto_pr` / `draft_pr` fields. For normal
implementation, the runner preserves the orchestrator's locked
`workflow: <id>` contract and calls
`takt_run_pending` only after explicit user run intent. The tool resolves the
named profile, starts all pending tasks through public `takt run`, and shares
the live raw PTY/widget lifecycle with `/takt:start`. It returns after the PTY
starts; use `takt_read_screen` and the widget for progress.

`takt_exec_prompt` remains available only for an explicit instant/interactive
`takt exec` request. That path owns clear → exec → prompt → `/go` and may enter
`pi-auto`; it is not used for the normal planner → enqueue → queue/run path.

When the user requires an exact builtin or project workflow, the runner uses
`takt_run_workflow` instead of treating `workflow:` as prompt prose. The tool
starts a bridge-owned direct TAKT run and forwards `--task`, `--workflow`,
provider/model, repository, and PR flags as separate arguments. Pass
`prNumber` instead of `task` for PR-review fixes; the bridge emits `--pr <N>` so
TAKT fetches review comments and preserves the PR base/head and branch context.
`task` and `prNumber` are mutually exclusive. Pi extension sources can be
injected temporarily for that run without modifying Pi settings.
An exact `#<number>` task remains a positional issue reference so TAKT fetches
the issue instead of treating it as literal task prose.
`autoPr` and `draftPr` require `pipeline:true`, matching TAKT's CLI contract;
the bridge rejects that invalid combination before launching a child process.

### Pi provider/model preflight

For Pi execution, `provider` is the TAKT executor and must remain `pi`.
`model` is a fully qualified Pi route in the form
`<pi-provider>/<pi-model>`, for example
`opencode-go/muse-spark-1.3-contributor`. On older/global TAKT releases that
support it, add the thinking level after the route:
`opencode-go/muse-spark-1.3-contributor:xhigh`. This suffix is not a provider
option or a model name; verify the selected TAKT release's syntax first.

`pi --list-models` only supplies candidates. The embedded TAKT runtime may
resolve models from its shipped catalog and `models.json` while not loading
Pi's `models-store.json`, so a candidate can still fail with a model-not-found
error. The model preflight must verify the exact route before enqueue/run and
must preserve the target profile/cwd. After launch, inspect the target's
`.takt/runs/*/meta.json`; the shared widget can show a stale row, and a PTY
start acknowledgement does not prove model resolution or task progress. Do not
create `.takt/runtime.yaml` or mutate global model settings just to retry a
missing route.

Use `takt_stop` to stop a stuck bridge-owned session without confirmation, and
`takt_set_mode` for explicit mode changes. `takt_read_screen` reports status,
PID, stage, and last exit so agents can tell `live` / `stale` / `completed` /
`unknown` apart and distinguish `pasting` / `sending_go` / `running`. During
paste stages the widget shows a truncated prompt preview instead of the full
body.

### Recovering after a killed or crashed run

A killed `takt run` leaves TAKT metadata behind: `.takt/tasks.yaml` keeps the
task `running` with a dead pid, and the task's clone keeps `status: running` in
`.takt/runs/<slug>/meta.json`. The bridge reports that honestly instead of
claiming the session completed:

- the live widget keeps a bridge-owned row only for PTYs this Pi session
  started. An active run that the bridge does not own renders with `🔭` and
  `observed (not bridge-owned)`;
- `takt_read_screen` adds `ownership:` (`bridge`, `observed`, `none`),
  `observedRun:`, and `observedRunning:` so a finished PTY no longer hides an
  active observed run;
- `/takt:start` / `takt_run_pending` refuse a *recent* unaccounted `running`
  record and name the recovery command instead of only saying "external
  session".

Recover in this order:

1. `takt_stop { profile: "<name>", forceObserved: true }` — reconciles
   stale/unknown `running` metadata to `aborted` without touching a live
   external pid. Without `forceObserved` the call only stops a bridge-owned PTY.
2. `takt_run_pending { profile: "<name>" }` — TAKT reconciles interrupted task
   records itself at startup (`Task was interrupted before this TAKT run
   started`), which releases the branch for the next enqueue.
3. `takt_enqueue_task` — a `running` record whose owner pid is gone no longer
   blocks the branch.

Queued work that TAKT never started can also be released by running `takt run`
with no pending tasks: the startup reconciliation marks the leftover record
failed.

`running` describes workflow activity. `ptyRunning` separately reports whether
the bridge still owns a live interactive TAKT terminal. A completed workflow
can therefore report `status: completed`, `running: false`, and
`ptyRunning: true` until that reusable terminal exits or is stopped; this does
not mean the workflow is still executing.

To continue a checkpoint without resubmitting the task, call
`takt_resume_run` after the owned PTY has stopped:

```json
{
  "profile": "dtm-cursor",
  "provider": "devin",
  "model": "swe-1-7"
}
```

For DTM Cursor, the bridge runs `takt --provider devin --model swe-1-7 resume`,
waits for TAKT's `Requeue` menu, and selects it with a literal Enter.
It does not run `takt clear` or paste the original task again. `takt_stop` also
accepts `forceObserved: true` to close stale/ownerless `running` metadata while
preserving unknown fields such as TAKT's checkpoint data. It never kills an
external live PID.

For non-DTM projects using a custom Pi provider, configure required Pi
extensions in the project's `.takt/config.yaml` under
`provider_options.pi.extensions`. TAKT 0.61 does not reliably carry
actor-local `provider_options` from an exec preset into the generated immutable
workflow, so the project-level setting is the stable route for models such as
`cursor/composer-2.5-fast`.

## Manual GO mode

Use manual mode when task clarification should never start execution
automatically:

```json
{
  "profile": "dtm-cursor",
  "prompt": "<task body>",
  "goMode": "manual",
  "replace": true
}
```

The bridge waits for the assistant's clarification response and a fresh
`Assistant>` prompt, then returns `sentGo: false` and `awaitingGo: true`.
Nothing sends `/go` until `takt_submit_go` is called. Legacy `sendGo: false`
selects the same manual behavior. Auto and explicit GO both send raw `/go` plus
Enter; bracketed paste remains reserved for multiline task bodies.

Force the skill with `/skill:takt-pi-runner <task body>`. If the bridge tool or
profile is unavailable, or the named profile resolves to a different cwd, the
skill stops with the exact reload/package or profile/cwd mismatch; it never uses
`taskkill`, Computer Use, a guessed cwd, direct shell `takt exec`, or another
provider.

The extension only controls child processes it started. A `takt run` or
`takt exec` process started in another terminal is observed through `.takt`
metadata once it creates a run, but Pi cannot safely attach to that terminal's
raw PTY. Such external activity never renders in the live widget automatically;
inspect it explicitly with `/takt:status [path]` or `takt_read_screen`, and Pi
still never kills it.

Typing `@<label> <verb>` in the editor runs those actions without any
slash command — the message never reaches the main agent:

- `@playground2 stop` — stop that session
- `@playground2 inspect` — open the live inspector
- `@playground2 tasks` — list/delete/reset its queued tasks
- `@playground2 flush` — flush its queued input
- `@playground2 status` — diagnostic status overlay
- `@playground2 live` — peek its raw screen
- `@playground2 talk <text>` — send a message (queued while executing)

A matching session is resolved from the `@` label (exact, then unique
prefix/suffix); unknown labels fall through to the agent.

## Conversational control and @ mentions

`/takt:ask @<label> <message>` sends a message to a specific TAKT session; with
one session `@` is optional. While a workflow is executing the message is
queued and flushed when the session is ready. The editor's `@` completion
now also lists running TAKT sessions next to file mentions — pick one to insert
`@<label>` and use it with `/takt:ask`.

`/takt:inspect` doubles as a control panel:

- `t` — talk to the selected session (conversational input)
- `s` — stop the selected session (confirms first)
- `l` — list the session's queued tasks, then reset one to pending or delete it

Stopping or mutating tasks edits `.takt/tasks.yaml` directly and is safe while
the bridge owns the terminal; avoid doing it while another daemon is running
the same queue.

## Inspecting what a session is doing

`/takt:inspect` opens a live, arrow-driven session list: every known session
shows its current state (`⏳q<N>` queue depth, step/phase/worker position,
elapsed clock, heartbeat/spinner). `↑`/`↓` move between sessions,
`Enter` opens the raw screen peek of the selected session, `Esc` closes. The
list refreshes once a second while open, so you can watch a workflow advance
without staring at the raw PTY.

### Session history visibility

`@` completion, `/takt:live`, `/takt:sessions`, `/takt:inspect`, and retained
non-running widget rows show activity from the latest three days. Running,
pending, and blocked work stays visible. Older completed, failed, stale, or
aborted history is hidden from these presentation surfaces only.
`.takt/tasks.yaml` and `.takt/runs/` are not deleted; use `/takt:status [path]` or
`takt_read_screen` for explicit diagnostics.

## Queued input while executing

Input typed while the workflow is executing no longer vanishes. Lines from
`/takt:send`, pi-mode submits, or takt-focus keystrokes are buffered per
project and shown as `⏳q<N>` on the session row. When the session reaches a
prompt again the buffer flushes as one ordered batch (`/takt:flush` forces it
early). Destructive lines (`/clear`, `rm -rf`, ...) are never auto-sent: they
stay queued behind a warning until confirmed.

## Interactive `takt exec`

`/takt:clear [path]` optionally clears the previous project exec session first.
Then `/takt:exec [path]` starts a fresh `takt exec` process in a selected project.
The command intentionally does not pass `--continue`. Use `/takt:send [path]`
to open Pi's multiline editor and send the issue body or `/go` explicitly to
that project. The bridge uses terminal bracketed-paste markers, so newlines stay
inside one TAKT input; submit the issue body first, then send `/go`. This keeps
normal Pi input focused on Pi while preserving the raw TAKT PTY screen above it.

## Dual input modes

The stacked widget shows the current input mode:

```text
input: [pi] | takt | pi-auto
```

Cycle with `F6` or `/takt:mode`. On Mac keyboards configured for media keys,
press `Fn+F6`; `Ctrl+Option+T` remains the macOS compatibility shortcut.
Windows keeps `Ctrl+Alt+T` unchanged. The first supported macOS terminals are
Apple Terminal and iTerm2.

| Mode | Behavior |
|---|---|
| `pi` | Default. Pi keeps editor focus. Use `/takt:send` or `takt_exec_prompt`. |
| `takt` | Human keys go to the active bridge-owned TAKT PTY. `F6` (macOS `Fn+F6`) and the platform compatibility shortcut are intercepted before TAKT sees them, so mode cycling keeps working; `/takt:mode` also switches. |
| `pi-auto` | Pi may call `takt_read_screen` / `takt_send_input` for short follow-ups. |

`takt_exec_prompt` enters `pi-auto` automatically after a successful submit.
`takt_read_screen` and `/takt:status` report `live`, `stale`, `completed`, or
`unknown`, plus PID, stage, and last exit when available. `takt` and `pi-auto`
require a running bridge-owned session. If that session exits, the bridge falls
back to `pi`. Destructive auto input such as `/clear`
still asks for confirmation. `/takt:stop` keeps an interactive confirm; the
`takt_stop` tool skips confirm so agents can recover cleanly.

### macOS startup and keyboard troubleshooting

The mode-cycle shortcut uses a platform keyboard adapter at the raw terminal
input boundary. The input-mode state machine remains platform-neutral. `F6` is
the primary shortcut on every OS; macOS displays `F6 / Fn+F6` because Mac
function keys may be configured as media keys. Unknown terminal bytes pass
through unchanged. macOS terminals that encode `Ctrl+Option+T` as raw
`ESC` + `Ctrl-T` are handled at the same boundary, so the shortcut still
cycles when Pi's editor keymap does not recognize that encoding.

The bridge defaults to the globally installed `takt` command. It does not
require a local TAKT checkout or per-session PATH setup. Before starting a
broker-owned PTY, Marionette repairs executable bits on `node-pty`'s
`spawn-helper`, including the hoisted npm layout used by Pi. If macOS still
reports `posix_spawnp failed`, check Xcode Command Line Tools and use an
absolute `TAKT_COMMAND` only when Pi was launched without the expected PATH.

## Live widget and diagnostics

`/takt` starts a run in the current project if no terminal session exists, or
shows the current stack. `/takt:live [path]` and `/takt:sessions` open an
Esc-closable overlay with the raw TAKT screen of the chosen session; the
stacked widget itself stays summary-only. The widget is placed above the normal
Pi editor, so Pi and multiple TAKT sessions stay visible together. Raw peek
overlays use a detached `node-pty` broker plus an xterm-compatible headless buffer so ANSI cursor
movement, clear-screen sequences, colors, and progress updates are rendered as
a screen rather than dumped as broken escape codes. Peek output is capped to
the latest lines to preserve Pi's editor space. While a bridge-owned PTY is
active, the widget also performs a lightweight 100 ms repaint fallback so the
spinner keeps turning even if host-side screen events are coalesced.

`/reload` detaches the old extension client but leaves its broker-owned TAKT
process alive. The replacement extension reconnects through a Unix socket on
macOS/Linux or a named pipe on Windows, keeps the same PID, and replays the
bounded raw transcript to restore the xterm screen. Execution stage, prompt
preview, and queued input are restored too, so an `awaiting_go` session can
still use `takt_submit_go` after reload. Broker discovery uses an authenticated
descriptor in a private per-user runtime directory. Quit and other real session
shutdowns still stop the owned process; a live broker with no reconnecting
client self-stops after five minutes. Adoption is not limited to reload: the
background refresh attaches to a running broker descriptor whenever this Pi
session holds no live session for that project, so a run started by a replaced
runtime instance reappears in the widget with its replayed screen and control
state. Processes Marionette never brokered - a plain `takt` started in another
terminal - still cannot be adopted, because there is no descriptor or
transcript to attach to.

The background project-stack refresh reads persistent `.takt/runs` metadata and
does not invoke `takt list`. The stacked widget itself only renders TAKT
processes owned by this Pi session; observed pending, blocked, failed, and stale
activity from other sessions stays out of the widget entirely. Queue
reconciliation is an on-demand diagnostic operation, so `/takt:status` may show
queue counts that the widget never displays. This is presentation cleanup only:
the bridge does not delete `.takt/tasks.yaml` entries or run history, so a
pending task can still be inspected and deliberately removed with TAKT's own
task-management flow.

The stacked live widget stays summary-only: one compact, session-owned row per
bridge-owned TAKT process.

```text
input: ⌨️ You are typing in Pi · TAKT runs beside you · cycle: F6 or /takt:mode
🎭 TAKT · 3 sessions · 1 running · 2 done
⠋ 🟢 repo-a · dual · builtin 🔨 implement 2/3 w1/2 · ⏱ 04:32
✅ repo-b · review · project — done · 12m
```

Rows carry discrete facts only: the resolved workflow source (`builtin`,
`user`, or `project`, printed next to the workflow name so duplicate names stay
distinguishable), step position (`2/3`), parallel worker completion (`w1/2`),
queued input (`⏳q<N>`), and the elapsed `⏱ mm:ss` clock. An active run this Pi
session does not own is marked `🔭 … observed (not bridge-owned)`, and a
manually stopped session disappears from the widget instead of turning into a
`✅` row; its persisted record is still reconciled to `aborted`, so recent
aborted activity stays visible in the session selectors and history views. Names
are elided as `head…tail` by width priority: label > workflow > step.

The ASCII progress line belongs to the `/takt:status` overlay, not to the widget.
For an active run with a workflow bundle it renders as one compact monospace
line, for example
`flow default · builtin [##########>---------] 2/3 step: implement · p1/3 execute`.
While a bridge-owned PTY is still preparing and no run metadata exists, the same
overlay line renders the bridge ladder instead, for example
`bridge [########>-----------] 3/6 stage waiting prompt`, for the `clearing`,
`starting`, `waiting prompt`, `pasting`, `sending go` and `running` stages; run
metadata always wins, and a stage outside that ladder prints no progress line.
The overlay's `stage:` line keeps the raw stage identifier in both cases.

### Per-step model selection (`/takt:models`)

`/takt:models [workflow]` selects a Pi model per workflow step before the
workflow starts. The command lists steps from project, user-global, and
builtin workflow YAML (top-level `workflow_call` steps expand one level),
then shows one type-to-filter dialog per step with every model `pi
--list-models` reports as candidates — auth-configured extension providers
appear automatically in Pi's candidate list, but that list does not prove the
embedded TAKT runtime can resolve the route. Run the model preflight before
starting the workflow; provider prerequisites stay linked behind the scenes,
but model availability remains a separate check.
Choosing `(inherit global default)` leaves a step untouched.

Selections merge into the project's `.takt/runtime.yaml` as runtime-v1
profiles (`provider: pi`) plus `<workflow>/<step>` targets, preserving
existing profiles and unrelated step targets. TAKT resolves these at run
start; an active runtime section must not coexist with legacy provider
settings such as `config.yaml` `provider_routing`, so projects using those
must migrate first or keep using their current configuration.

In the default `pi` mode the widget does not capture keyboard focus. Use
`/takt:send` for explicit interactive input, `/takt:mode takt` for direct PTY
focus, and `/takt:stop` to stop TAKT. When a bridge-owned child exits, is
stopped, or its bridge-tracked exec run reaches a terminal status, the live
widget is cleared. A historical completed run is not enough to clear a newly
started session. While a bridge-owned PTY is preparing and TAKT reports no
active counts, the stack keeps only the current project as a compact
`preparing` card. Use `/takt:status` or `takt_read_screen` for final diagnostics.

`/takt:status` remains available as an optional diagnostic overlay. It is not
the execution view and is not polled into the live output widget. Its labels and
plain state words follow the `/takt:lang` widget language like the live stack,
while machine values (the project path, `pid`, `stage`, the `last exit`
code/signal, run slug/task, and the ASCII progress line) stay verbatim. It is the
explicit path that reconciles `.takt/runs` with `takt list`; a malformed task
queue therefore produces one actionable diagnostic error instead of a
repeating background warning. Unexpected background refresh failures follow
the same policy: one warning, then an inline `xN` count for the same error;
successful refresh resets the counter.

For active, stale, or failed runs, `/takt:status` also reads the latest
`.takt/runs/<slug>/logs/*.jsonl` tail (64 KiB) and shows a compact
`log details` line with recent step, phase, worker progress, and a capped,
sanitized error excerpt when present. Missing logs show `no logs`; malformed
tail lines are skipped without failing the overlay. The live widget and
`takt_read_screen` stay summary-only and do not surface raw NDJSON payloads.

The diagnostic overlay's `running`, `pending`, `blocked`, `failed`, and
`completed` counts are reconciled from both sources. A running metadata record
is `live` only when a matching metadata/task record exposes a live owner PID; a
dead PID is `stale`, and a missing PID is `unknown`. `completed` and `stale`
observations do not block the next bridge-owned exec; `live` and unresolved
`unknown` sessions remain protected from duplicate starts.

## macOS environment

Pi started from Finder or a launch agent can have a shorter `PATH` than a
Terminal session. If `takt` works in Terminal but Pi reports `ENOENT`, set
an absolute path with `TAKT_COMMAND=/opt/homebrew/bin/takt` (adjust for Intel Homebrew or a
custom install). If `node-pty` has no matching native prebuild, install Xcode
Command Line Tools with `xcode-select --install`.

After `npm ci` / `npm install`, this package runs
`scripts/ensure-node-pty-helpers.mjs` so `node-pty`'s `spawn-helper` binaries
are executable. Without that chmod, macOS can fail PTY spawn with
`posix_spawnp failed` because the published helpers are mode `0644`.
