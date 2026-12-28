import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import register from "../extensions/index.ts";
import { TaktRunController } from "../lib/takt-run-controller.ts";

const DEAD_OWNER_PID = "999999999";

function createContext(cwd) {
  const notifications = [];
  const statuses = [];
  const widgetUpdates = [];
  return {
    cwd,
    mode: "tui",
    hasUI: true,
    notifications,
    statuses,
    widgetUpdates,
    ui: {
      notify(message, type) {
        notifications.push({ message, type });
      },
      setStatus(key, value) {
        statuses.push({ key, value });
      },
      setWidget(key, widget, options) {
        widgetUpdates.push({ key, widget, options });
      },
      onTerminalInput() {
        return () => {};
      },
      select: async () => undefined,
      confirm: async () => true,
      input: async () => undefined,
      editor: async () => undefined,
      custom: async () => undefined,
    },
  };
}

function loadExtension() {
  const tools = new Map();
  const events = new Map();
  const pi = {
    registerTool(tool) {
      tools.set(tool.name, tool);
    },
    on(name, handler) {
      events.set(name, handler);
    },
    registerCommand() {},
    registerShortcut() {},
  };
  register(pi);
  return { tools, events };
}

async function invoke(tools, name, params, context) {
  return tools.get(name).execute("test-call", params, undefined, () => {}, context);
}

function writeProfile(configRoot, cwd) {
  const directory = join(configRoot, "pi-takt-bridge");
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "profiles.json"),
    JSON.stringify({ version: 1, profiles: [{ name: "pi-docs", cwd, preset: "default" }] }),
    "utf8",
  );
}

function writeProjects(configRoot, paths) {
  const directory = join(configRoot, "pi-takt-bridge");
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "projects.json"),
    JSON.stringify({ version: 1, projects: paths }),
    "utf8",
  );
}

function readProjects(configRoot) {
  return JSON.parse(readFileSync(join(configRoot, "pi-takt-bridge", "projects.json"), "utf8")).projects;
}

function createTaktCommand(directory) {
  const nodeScript = join(directory, "fake-takt.mjs");
  writeFileSync(nodeScript, [
    'import { appendFileSync } from "node:fs";',
    "const logPath = process.env.TEST_TAKT_LOG;",
    "const args = process.argv.slice(2);",
    "const operation = args.at(-1) === \"resume\" ? \"resume\" : args[0];",
    "const preset = operation === \"exec\" ? args[1] : undefined;",
    "const event = (value) => appendFileSync(logPath, `${value}\\n`);",
    "if (operation === \"list\") {",
    "  if (process.env.TEST_LIST_MODE === \"fail\") {",
    "    process.stderr.write(\"invalid task list\\n\");",
    "    process.exit(7);",
    "  }",
    "  const taskMode = process.env.TEST_TASK_MODE;",
    "  const tasks = taskMode === \"pending\"",
    "    ? [{ kind: \"pending\", name: \"pending-task\" }]",
    "    : taskMode === \"external\" || taskMode === \"stale\"",
    "      ? [{ kind: \"running\", ownerPid: Number(process.env.TEST_OWNER_PID), stage: \"external-stage\" }]",
    "    : [];",
    "  process.stdout.write(JSON.stringify({ tasks }) + \"\\n\");",
    "  process.exit(0);",
    "}",
    "if (operation === \"clear\") {",
    "  event(\"clear\");",
    "  if (process.env.TEST_CLEAR_MODE === \"fail\") process.exit(7);",
    "  process.exit(0);",
    "}",
    "if (operation === \"run\") {",
    "  if (process.env.TEST_RUN_MODE === \"long\") {",
    "    event(\"run:long\");",
    "    process.stdout.write(\"attach-target-output\\r\\n\");",
    "    setInterval(() => {}, 1000);",
    "  } else if (process.env.TEST_RUN_MODE === \"slow\") {",
    "    event(\"run:slow\");",
    "    process.stdout.write(\"Running pending tasks…\\r\\n\");",
    "    process.on(\"SIGINT\", () => { event(\"signal:run\"); process.exit(130); });",
    "    setTimeout(() => process.exit(0), Number(process.env.TEST_RUN_EXIT_DELAY_MS || 1500));",
    "  } else {",
    "    event(\"run\");",
    "    process.stdout.write(\"Running pending tasks…\\r\\n\");",
    "    process.on(\"SIGINT\", () => { event(\"signal:run\"); process.exit(130); });",
    "    setTimeout(() => process.exit(0), 80);",
    "  }",
    "}",
    "else if (operation === \"resume\") {",
    "  event(`resume:${args.join(\"|\")}`);",
    "  process.on(\"SIGINT\", () => { event(\"signal:resume\"); process.exit(130); });",
    "  process.stdout.write(\"Select action:\\r\\n> Requeue\\r\\n  Cancel\\r\\n\");",
    "  process.stdin.setEncoding(\"utf8\");",
    "  if (process.stdin.isTTY) process.stdin.setRawMode(true);",
    "  process.stdin.once(\"data\", () => { event(\"resume:requeue\"); if (process.env.TEST_RESUME_MODE === \"stale-run\") { process.stdout.write(\"[ERROR] Workflow \\\"exec-x\\\" not found for direct run \\\"20260817-x\\\"\\r\\n\"); setTimeout(() => process.exit(1), 30); } else { process.stdout.write(\"Resuming workflow…\\r\\n\"); } });",
    "} else {",
    "if (operation !== \"exec\") {",
    "  event(`workflow:${args.join(\"|\")}`);",
    "  event(`extensions:${process.env.TAKT_PROVIDER_OPTIONS_PI_EXTENSIONS || \"\"}`);",
    "  process.on(\"SIGINT\", () => { event(\"signal:workflow\"); process.exit(130); });",
    "  process.stdout.write(\"Starting workflow…\\r\\n\");",
    "  const workflowExitCode = Number(process.env.TEST_WORKFLOW_EXIT_CODE);",
    "  if (Number.isInteger(workflowExitCode)) {",
    "    process.on(\"exit\", (code) => event(`exit:workflow:${code}`));",
    "    setTimeout(() => process.exit(workflowExitCode), 100);",
    "  }",
    "} else {",
    "event(`exec:${preset}`);",
    "process.on(\"exit\", (code) => event(`exit:${preset}:${code}`));",
    "process.on(\"SIGINT\", () => { event(`signal:${preset}`); process.exit(130); });",
    "process.stdout.write(\"Assistant>\\r\\n\");",
    "process.stdin.setEncoding(\"utf8\");",
    "process.stdin.on(\"data\", (data) => {",
    "  const isGo = data.includes(\"/go\");",
    "  event(`input:${preset}:${isGo ? \"go\" : \"body\"}`);",
    "  if (!isGo) {",
    "    process.stdout.write(\"clarifying task…\\r\\n\");",
    "    const delay = Number(process.env.TEST_PROMPT_DELAY_MS || 5);",
    "    setTimeout(() => { event(`ready:${preset}`); process.stdout.write(\"Assistant>\\r\\n\"); }, delay);",
    "  } else {",
    "    process.stdout.write(\"Assistant> /go\\r\\nStarting workflow…\\r\\n\");",
    "  }",
    "  if (preset === \"second\" && data.includes(\"/go\")) {",
    "    event(\"natural:second\");",
    "    process.exit(0);",
    "  }",
    "});",
    "}",
    "}",
  ].join("\n"), "utf8");

  const quote = (value) => `"${value.replaceAll('"', '\\"')}"`;
  if (process.platform === "win32") {
    const command = join(directory, "fake-takt.cmd");
    writeFileSync(command, `@echo off\r\n@${quote(process.execPath)} ${quote(nodeScript)} %*\r\n`, "utf8");
    return command;
  }
  const command = join(directory, "fake-takt.sh");
  writeFileSync(command, `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(nodeScript)} "$@"\n`, "utf8");
  chmodSync(command, 0o755);
  return command;
}

function configureEnvironment(root, command, logPath, taskMode, listMode = "ok") {
  const previous = new Map([
    ["APPDATA", process.env.APPDATA],
    ["XDG_CONFIG_HOME", process.env.XDG_CONFIG_HOME],
    ["TAKT_CONFIG_DIR", process.env.TAKT_CONFIG_DIR],
    ["TAKT_COMMAND", process.env.TAKT_COMMAND],
    ["TEST_TAKT_LOG", process.env.TEST_TAKT_LOG],
    ["TEST_TASK_MODE", process.env.TEST_TASK_MODE],
    ["TEST_LIST_MODE", process.env.TEST_LIST_MODE],
    ["TEST_OWNER_PID", process.env.TEST_OWNER_PID],
    ["TEST_CLEAR_MODE", process.env.TEST_CLEAR_MODE],
    ["TEST_PROMPT_DELAY_MS", process.env.TEST_PROMPT_DELAY_MS],
    ["TEST_WORKFLOW_EXIT_CODE", process.env.TEST_WORKFLOW_EXIT_CODE],
    ["TEST_RESUME_MODE", process.env.TEST_RESUME_MODE],
    ["TEST_RUN_MODE", process.env.TEST_RUN_MODE],
    ["TEST_RUN_EXIT_DELAY_MS", process.env.TEST_RUN_EXIT_DELAY_MS],
    ["TAKT_QUEUE_AUTO_CONTINUE_MAX", process.env.TAKT_QUEUE_AUTO_CONTINUE_MAX],
  ]);
  process.env.APPDATA = root;
  process.env.XDG_CONFIG_HOME = root;
  process.env.TAKT_CONFIG_DIR = root;
  process.env.TAKT_COMMAND = command;
  process.env.TEST_TAKT_LOG = logPath;
  process.env.TEST_TASK_MODE = taskMode;
  process.env.TEST_LIST_MODE = listMode;
  process.env.TEST_OWNER_PID = taskMode === "stale" ? DEAD_OWNER_PID : String(process.pid);
  return () => {
    for (const [name, value] of previous) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  };
}

test("exec waits for a fresh Assistant prompt before sending /go", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-fresh-go-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  process.env.TEST_PROMPT_DELAY_MS = "150";
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "wait before go",
      clear: false,
      preset: "delayed",
    }, context);
    assert.equal(result.details.sentGo, true);
    const lines = logLines(logPath);
    assert.ok(lines.indexOf("input:delayed:body") < lines.indexOf("ready:delayed"));
    assert.ok(lines.indexOf("ready:delayed") < lines.indexOf("input:delayed:go"));
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("manual GO mode never submits /go until takt_submit_go is called", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-manual-go-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const started = await invoke(tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "clarify but do not go",
      clear: false,
      preset: "manual",
      goMode: "manual",
    }, context);
    assert.equal(started.details.goMode, "manual");
    assert.equal(started.details.sentGo, false);
    assert.equal(started.details.awaitingGo, true);
    assert.equal(logLines(logPath).includes("input:manual:go"), false);

    const screen = await invoke(tools, "takt_read_screen", { rows: 4 }, context);
    assert.equal(screen.details.stage, "awaiting_go");

    const submitted = await invoke(tools, "takt_submit_go", { profile: "pi-docs" }, context);
    assert.equal(submitted.details.sentGo, true);
    assert.equal(logLines(logPath).includes("input:manual:go"), true);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("exact workflow run forwards workflow, Pi model, extensions, and regular PR flags", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-workflow-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_run_workflow", {
      profile: "pi-docs",
      task: "#1478",
      workflow: "takt-default",
      provider: "pi",
      model: "openai-codex/gpt-5.6-luna:max",
      extensions: ["npm:context-mode", "npm:pi-fff"],
      repo: "nrslib/takt",
      pipeline: true,
      autoPr: true,
    }, context);

    assert.equal(result.details.workflow, "takt-default");
    assert.equal(result.details.pipeline, true);
    assert.equal(result.details.autoPr, true);
    assert.equal(result.details.draftPr, false);
    assert.deepEqual(result.details.extensions, ["npm:context-mode", "npm:pi-fff"]);
    const lines = await waitFor(() => {
      const observed = logLines(logPath);
      // The fake TAKT command appends the workflow and extensions lines as two
      // separate writes; wait for both so a poll between them cannot flake.
      return observed.some((line) => line.startsWith("workflow:"))
        && observed.some((line) => line.startsWith("extensions:"))
        ? observed
        : undefined;
    });
    assert.ok(lines.includes(
      "workflow:#1478|--workflow|takt-default|--provider|pi|--model|openai-codex/gpt-5.6-luna:max|--repo|nrslib/takt|--pipeline|--auto-pr",
    ));
    assert.ok(lines.includes('extensions:["npm:context-mode","npm:pi-fff"]'));
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("exact PR workflow run forwards native --pr context without task prose", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-pr-workflow-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_run_workflow", {
      profile: "pi-docs",
      prNumber: 1485,
      workflow: "review-fix-takt-default",
      provider: "pi",
      model: "openai-codex/gpt-5.6-luna:max",
      pipeline: true,
      autoPr: true,
    }, context);

    assert.equal(result.details.prNumber, 1485);
    assert.equal("task" in result.details, false);
    const lines = await waitFor(() => {
      const observed = logLines(logPath);
      return observed.some((line) => line.startsWith("workflow:")) ? observed : undefined;
    });
    assert.ok(lines.includes(
      "workflow:--pr|1485|--workflow|review-fix-takt-default|--provider|pi|--model|openai-codex/gpt-5.6-luna:max|--pipeline|--auto-pr",
    ));
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("reload reconnects to the broker-owned PTY and restores its screen", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-reload-reconnect-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const first = loadExtension();
  const firstContext = createContext(project);
  let second;
  let secondContext;

  try {
    await invoke(first.tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "survive reload",
      clear: false,
      preset: "reload-test",
      goMode: "manual",
    }, firstContext);

    const before = await invoke(first.tools, "takt_read_screen", { rows: 8 }, firstContext);
    assert.equal(before.details.ptyRunning, true);
    assert.match(before.content[0].text, /Assistant>/);

    await first.events.get("session_shutdown")?.({ reason: "reload" }, firstContext);
    assert.equal(logLines(logPath).includes("signal:reload-test"), false);

    second = loadExtension();
    secondContext = createContext(project);
    await second.events.get("session_start")?.({ reason: "reload" }, secondContext);
    const after = await invoke(second.tools, "takt_read_screen", { rows: 8 }, secondContext);
    assert.equal(after.details.ptyRunning, true);
    assert.equal(after.details.pid, before.details.pid);
    assert.match(after.content[0].text, /Assistant>/);

    const submitted = await invoke(second.tools, "takt_submit_go", { profile: "pi-docs" }, secondContext);
    assert.equal(submitted.details.sentGo, true);
    assert.equal(logLines(logPath).includes("input:reload-test:go"), true);
  } finally {
    if (second && secondContext) {
      await second.events.get("session_shutdown")?.({ reason: "quit" }, secondContext);
    } else {
      await first.events.get("session_shutdown")?.({ reason: "quit" }, firstContext);
    }
    restoreEnvironment();
  }
});

test("reload reconnect classifies a detached nonzero exit as failed", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-reload-failure-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  process.env.TEST_WORKFLOW_EXIT_CODE = "7";
  const first = loadExtension();
  const firstContext = createContext(project);
  let second;
  let secondContext;

  try {
    await invoke(first.tools, "takt_run_workflow", {
      profile: "pi-docs",
      task: "fail while detached",
      workflow: "test-workflow",
      provider: "pi",
      model: "openai-codex/gpt-5.6-luna:max",
    }, firstContext);
    await first.events.get("session_shutdown")?.({ reason: "reload" }, firstContext);
    // The PTY must exit while the broker is detached. A fixed sleep raced the
    // Windows PTY spawn: the fake workflow exits 100ms after its own spawn, and
    // a loaded runner that spawns late could re-attach before that exit and see
    // a still-live PTY. Wait for the detached child's own exit record instead.
    await waitFor(() => logLines(logPath).includes("exit:workflow:7") || undefined, 15_000);

    second = loadExtension();
    secondContext = createContext(project);
    await second.events.get("session_start")?.({ reason: "reload" }, secondContext);
    // The broker relays the exit asynchronously, so poll the real diagnostic
    // until the reconnected controller has applied the completed state.
    const after = await waitFor(async () => {
      const screen = await invoke(second.tools, "takt_read_screen", { rows: 8 }, secondContext);
      return screen.details.ptyRunning ? undefined : screen;
    }, 15_000);
    assert.equal(after.details.stage, "failed");
    assert.equal(after.details.lastExit.code, 7);
  } finally {
    delete process.env.TEST_WORKFLOW_EXIT_CODE;
    if (second && secondContext) {
      await second.events.get("session_shutdown")?.({ reason: "quit" }, secondContext);
    } else {
      await first.events.get("session_shutdown")?.({ reason: "quit" }, firstContext);
    }
    restoreEnvironment();
  }
});

test("exact workflow run requires one valid task or PR source", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-workflow-source-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    await assert.rejects(
      invoke(tools, "takt_run_workflow", {
        profile: "pi-docs",
        task: "Fix PR #1485",
        prNumber: 1485,
        workflow: "review-fix-takt-default",
      }, context),
      /accepts either task or prNumber, not both/,
    );
    await assert.rejects(
      invoke(tools, "takt_run_workflow", {
        profile: "pi-docs",
        workflow: "review-fix-takt-default",
      }, context),
      /requires task or prNumber/,
    );
    await assert.rejects(
      invoke(tools, "takt_run_workflow", {
        profile: "pi-docs",
        prNumber: 0,
        workflow: "review-fix-takt-default",
      }, context),
      /prNumber must be a positive safe integer/,
    );
    assert.deepEqual(logLines(logPath), []);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("resume requeues a checkpoint with the requested Pi model and without clear", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-resume-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_resume_run", {
      profile: "pi-docs",
      provider: "pi",
      model: "cursor/composer-2.5-fast",
    }, context);
    assert.equal(result.details.provider, "pi");
    assert.equal(result.details.model, "cursor/composer-2.5-fast");
    const lines = logLines(logPath);
    assert.ok(lines.includes("resume:--provider|pi|--model|cursor/composer-2.5-fast|resume"));
    assert.ok(lines.includes("resume:requeue"));
    assert.equal(lines.includes("clear"), false);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("resume fails fast when TAKT targets a stale run without a workflow", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-resume-stale-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  process.env.TEST_RESUME_MODE = "stale-run";
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    await assert.rejects(
      invoke(tools, "takt_resume_run", { profile: "pi-docs", provider: "pi" }, context),
      /not found for direct run/,
    );
    const lines = logLines(logPath);
    assert.ok(lines.includes("resume:--provider|pi|resume"));
    assert.ok(lines.includes("resume:requeue"));
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("run pending starts all queued tasks through the shared bridge PTY lifecycle", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-run-pending-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(join(root, "builtins", "en", "workflows"), { recursive: true });
  writeFileSync(join(root, "builtins", "en", "workflows", "default.yaml"), "name: default\nsteps: []\n", "utf8");
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "pending");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const catalog = await invoke(tools, "takt_workflow_catalog", { profile: "pi-docs" }, context);
    assert.equal(catalog.details.ready, true);
    assert.deepEqual(catalog.details.workflows.map((entry) => entry.name), ["default"]);
    const result = await invoke(tools, "takt_run_pending", { profile: "pi-docs" }, context);
    assert.equal(result.details.started, true);
    assert.equal(result.details.pending, 1);
    await waitFor(() => logLines(logPath).includes("run"));
    assert.ok(logLines(logPath).includes("run"));
    const screen = await waitFor(async () => {
      const current = await invoke(tools, "takt_read_screen", { rows: 4 }, context);
      return current.details.status === "completed" ? current : undefined;
    });
    assert.equal(screen.details.stage, "completed");
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("queue continues with a follow-up run while pending tasks remain", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-auto-continue-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(join(root, "builtins", "en", "workflows"), { recursive: true });
  writeFileSync(join(root, "builtins", "en", "workflows", "default.yaml"), "name: default\nsteps: []\n", "utf8");
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "pending");
  process.env.TAKT_QUEUE_AUTO_CONTINUE_MAX = "2";
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_run_pending", { profile: "pi-docs" }, context);
    assert.equal(result.details.started, true);

    // The fake `takt list` keeps reporting one pending task, so the bridge must
    // chain one operator run plus two follow-ups and then stop at the cap.
    await waitFor(
      () => context.notifications.some((entry) => /automatic continuation stopped after 2 follow-up run/.test(entry.message)),
      25_000,
    );
    const runs = logLines(logPath).filter((line) => line === "run").length;
    assert.equal(runs, 3, `expected the initial run plus two follow-ups, saw ${runs}`);
    assert.ok(
      context.notifications.some((entry) => /follow-up run 1\/2/.test(entry.message)),
      JSON.stringify(context.notifications),
    );
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("a drained queue session cannot be rearmed by a later status read", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-auto-continue-drain-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(join(root, "builtins", "en", "workflows"), { recursive: true });
  writeFileSync(join(root, "builtins", "en", "workflows", "default.yaml"), "name: default\nsteps: []\n", "utf8");
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "pending");
  process.env.TAKT_QUEUE_AUTO_CONTINUE_MAX = "5";
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    await invoke(tools, "takt_run_pending", { profile: "pi-docs" }, context);
    // The queue still reports a pending task, so exactly one follow-up starts.
    await waitFor(
      () => context.notifications.some((entry) => /follow-up run 1\/5/.test(entry.message)) || undefined,
      25_000,
    );
    // Drain the queue while the follow-up runs: its completion refresh must end
    // the queue session instead of leaving `queueRunActive` set.
    process.env.TEST_TASK_MODE = "none";
    await waitFor(() => logLines(logPath).filter((line) => line === "run").length >= 2 || undefined, 25_000);
    await new Promise((resolve) => setTimeout(resolve, 2_500));

    // A task enqueued after the drain, plus a status read, must not start a run
    // on its own: a drained queue is not a queue session anymore.
    process.env.TEST_TASK_MODE = "pending";
    await invoke(tools, "takt_read_screen", { rows: 8 }, context);
    // Two refresh ticks are enough for a wrongly armed continuation to start a
    // third `takt run`.
    await new Promise((resolve) => setTimeout(resolve, 6_000));

    assert.equal(logLines(logPath).filter((line) => line === "run").length, 2);
    assert.equal(
      context.notifications.filter((entry) => /follow-up run/.test(entry.message)).length,
      1,
      JSON.stringify(context.notifications),
    );
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("a failed task-list read keeps the continuation budget", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-auto-continue-list-fail-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(join(root, "builtins", "en", "workflows"), { recursive: true });
  writeFileSync(join(root, "builtins", "en", "workflows", "default.yaml"), "name: default\nsteps: []\n", "utf8");
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "pending");
  process.env.TAKT_QUEUE_AUTO_CONTINUE_MAX = "1";
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    await invoke(tools, "takt_run_pending", { profile: "pi-docs" }, context);
    await waitFor(
      () => context.notifications.some((entry) => /follow-up run 1\/1/.test(entry.message)) || undefined,
      25_000,
    );
    // The follow-up run finishes while `takt list` is broken. A task-list-free
    // summary reports `pending: 0`, so a continuation decision taken from it
    // would look drained and reset the budget that was just spent.
    process.env.TEST_LIST_MODE = "fail";
    await new Promise((resolve) => setTimeout(resolve, 3_500));
    process.env.TEST_LIST_MODE = "ok";

    // With the budget intact the chain must stop at the cap (1 follow-up and a
    // one-time notice) instead of starting a second follow-up run.
    await waitFor(
      () => context.notifications.some((entry) => /automatic continuation stopped after 1 follow-up run/.test(entry.message)) || undefined,
      25_000,
    );
    assert.equal(logLines(logPath).filter((line) => line === "run").length, 2);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("reload keeps draining the queue run the broker still holds", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-auto-continue-reload-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(join(root, "builtins", "en", "workflows"), { recursive: true });
  writeFileSync(join(root, "builtins", "en", "workflows", "default.yaml"), "name: default\nsteps: []\n", "utf8");
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "pending");
  process.env.TAKT_QUEUE_AUTO_CONTINUE_MAX = "1";
  process.env.TEST_RUN_MODE = "slow";
  process.env.TEST_RUN_EXIT_DELAY_MS = "2500";
  const first = loadExtension();
  const firstContext = createContext(project);

  try {
    await first.events.get("session_start")?.({ reason: "startup" }, firstContext);
    await invoke(first.tools, "takt_run_pending", { profile: "pi-docs" }, firstContext);
    await waitFor(() => logLines(logPath).includes("run:slow") || undefined, 15_000);

    // Reload while the queue run is still alive. The broker keeps the PTY, so
    // the queue session has to survive with it: the next runtime must still
    // chain the follow-up run once this one exits.
    await first.events.get("session_shutdown")?.({ reason: "reload" }, firstContext);
    const second = loadExtension();
    const secondContext = createContext(project);
    try {
      await second.events.get("session_start")?.({ reason: "reload" }, secondContext);
      await waitFor(
        () => secondContext.notifications.some((entry) => /follow-up run 1\/1/.test(entry.message)) || undefined,
        25_000,
      );
      // The follow-up is announced just before it starts; wait for its own run.
      await waitFor(
        () => logLines(logPath).filter((line) => line === "run:slow").length >= 2 || undefined,
        15_000,
      );
      // Drain the queue and let the follow-up finish before shutting down, so
      // the test does not stop the runtime while a chained run is starting.
      process.env.TEST_TASK_MODE = "none";
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    } finally {
      await second.events.get("session_shutdown")?.({ reason: "quit" }, secondContext);
    }
  } finally {
    restoreEnvironment();
  }
});

test("starting an exec ends the queue session", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-auto-continue-exec-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(join(root, "builtins", "en", "workflows"), { recursive: true });
  writeFileSync(join(root, "builtins", "en", "workflows", "default.yaml"), "name: default\nsteps: []\n", "utf8");
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "pending");
  process.env.TAKT_QUEUE_AUTO_CONTINUE_MAX = "5";
  process.env.TEST_RUN_MODE = "slow";
  process.env.TEST_RUN_EXIT_DELAY_MS = "2500";
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    await invoke(tools, "takt_run_pending", { profile: "pi-docs" }, context);
    await waitFor(
      () => context.notifications.some((entry) => /follow-up run 1\/5/.test(entry.message)) || undefined,
      25_000,
    );
    await waitFor(
      () => logLines(logPath).filter((line) => line === "run:slow").length >= 2 || undefined,
      15_000,
    );
    // The operator takes over with an exec session while the follow-up runs.
    // That ends the queue session: nothing may chain a `takt run` afterwards,
    // even though the task list still reports pending work.
    await invoke(tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "operator takeover",
      clear: false,
      preset: "takeover",
    }, context);
    await waitFor(() => logLines(logPath).includes("input:takeover:go") || undefined, 15_000);
    await new Promise((resolve) => setTimeout(resolve, 6_000));

    assert.equal(
      context.notifications.filter((entry) => /follow-up run/.test(entry.message)).length,
      1,
      JSON.stringify(context.notifications),
    );
    // The takeover ends the queue session: no `takt run` may be logged after
    // the operator's exec starts, even though the task list still reports
    // pending work.
    const log = logLines(logPath);
    const takeoverIndex = log.indexOf("exec:takeover");
    assert.ok(takeoverIndex >= 0, `exec takeover did not start: ${JSON.stringify(log)}`);
    assert.equal(
      log.slice(takeoverIndex).filter((line) => line === "run").length,
      0,
      `chained a takt run after the takeover: ${JSON.stringify(log)}`,
    );
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

async function waitFor(check, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) {
      return result;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`condition did not settle within ${timeoutMs}ms`);
}

function logLines(path) {
  if (!existsSync(path)) {
    return [];
  }
  return readFileSync(path, "utf8").trim().split("\n").filter(Boolean);
}

function writeCompletedRunMeta(project, slug = "completed-run", timestamp = new Date()) {
  const runRoot = join(project, ".takt", "runs", slug);
  const now = timestamp.toISOString();
  mkdirSync(runRoot, { recursive: true });
  writeFileSync(join(runRoot, "meta.json"), JSON.stringify({
    task: "completed workflow",
    workflow: "exec-test",
    runSlug: slug,
    runRoot,
    reportDirectory: join(runRoot, "reports"),
    contextDirectory: join(runRoot, "context"),
    logsDirectory: join(runRoot, "logs"),
    status: "completed",
    startTime: now,
    endTime: now,
    updatedAt: now,
  }), "utf8");
}

function writeOwnerlessRunningMeta(project, slug = "stale-run", ownerPid) {
  const runRoot = join(project, ".takt", "runs", slug);
  const now = new Date().toISOString();
  mkdirSync(runRoot, { recursive: true });
  writeFileSync(join(runRoot, "meta.json"), JSON.stringify({
    task: "checkpointed workflow",
    workflow: "exec-test",
    runSlug: slug,
    runRoot,
    reportDirectory: join(runRoot, "reports"),
    contextDirectory: join(runRoot, "context"),
    logsDirectory: join(runRoot, "logs"),
    status: "running",
    ...(ownerPid === undefined ? {} : { ownerPid }),
    startTime: now,
    updatedAt: now,
    resume_point: { iteration: 15 },
  }), "utf8");
  return join(runRoot, "meta.json");
}

test("extension replaces owned exec and starts again after natural exit", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-extension-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const first = await invoke(tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "first body",
      preset: "first",
    }, context);
    assert.equal(first.details.replaced, false);

    const second = await invoke(tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "second body",
      clear: false,
      replace: true,
      preset: "second",
    }, context);
    assert.equal(second.details.replaced, true);

    const completed = await waitFor(async () => {
      const result = await invoke(tools, "takt_read_screen", { rows: 4 }, context);
      return result.details.status === "completed" ? result.details : undefined;
    });
    assert.equal(completed.stage, "completed");
    assert.equal(completed.lastExit.code, 0);
    assert.equal(typeof completed.pid, "number");
    // Run outcome retention: the widget stays mounted with the ✅ outcome row
    // instead of being cleared the moment the run finishes.
    assert.notEqual(context.widgetUpdates.at(-1)?.widget, undefined);
    assert.ok(context.notifications.some(
      (entry) => entry.message.includes("✅ TAKT project finished") && entry.type === "info",
    ), String(context.notifications.map((entry) => entry.message)));

    const third = await invoke(tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "third body",
      preset: "third",
    }, context);
    assert.equal(third.details.replaced, false);

    const lines = logLines(logPath);
    const firstClear = lines.indexOf("clear");
    const firstExec = lines.indexOf("exec:first");
    const firstExit = lines.indexOf("exit:first:130");
    const secondClear = lines.indexOf("clear", firstExit + 1);
    const secondExec = lines.indexOf("exec:second");
    const secondExit = lines.indexOf("exit:second:0");
    const thirdClear = lines.indexOf("clear", secondExit + 1);
    const thirdExec = lines.indexOf("exec:third");
    assert.ok(firstClear >= 0 && firstClear < firstExec);
    assert.ok(firstExec < firstExit && firstExit < secondClear && secondClear < secondExec);
    assert.ok(secondExec < secondExit && secondExit < thirdClear && thirdClear < thirdExec);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("stopping a bridge-owned PTY clears the live widget", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-stop-widget-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    await invoke(tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "stop and clear widget",
      clear: false,
      preset: "first",
    }, context);
    assert.ok(context.widgetUpdates.some((update) => update.widget !== undefined));

    const result = await invoke(tools, "takt_stop", { profile: "pi-docs" }, context);
    assert.equal(result.details.stopped, true);
    assert.equal(context.widgetUpdates.at(-1)?.widget, undefined);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("completed exec workflow keeps the retained outcome widget alive", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-completed-widget-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    writeCompletedRunMeta(project, "historical-run", new Date(Date.now() - 60_000));
    await invoke(tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "workflow that completes while exec waits",
      clear: false,
      preset: "first",
    }, context);
    assert.ok(context.widgetUpdates.some((update) => update.widget !== undefined));

    await new Promise((resolve) => setTimeout(resolve, 2_200));
    assert.notEqual(context.widgetUpdates.at(-1)?.widget, undefined);

    // The completed run keeps the widget mounted with the retained ✅/❌ row.
    writeCompletedRunMeta(project);
    await new Promise((resolve) => setTimeout(resolve, 2_200));
    assert.notEqual(context.widgetUpdates.at(-1)?.widget, undefined);
    const screen = await invoke(tools, "takt_read_screen", { rows: 4 }, context);
    assert.equal(screen.details.status, "completed");
    assert.equal(screen.details.running, false);
    assert.equal(screen.details.ptyRunning, true);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("project setup registers a profile and materializes a project-local preset", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-project-setup-extension-"));
  const project = join(root, "project");
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(project);
  mkdirSync(join(root, "exec", "presets"), { recursive: true });
  writeFileSync(join(root, "exec", "presets", "pi-docs.yaml"), "name: pi-docs\nworkers: []\n", "utf8");
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_project_setup", {
      profile: "bridge",
      cwd: project,
      preset: "pi-docs",
    }, context);
    assert.equal(result.details.profile, "bridge");
    assert.equal(result.details.presetSource, "global");
    assert.equal(existsSync(join(project, ".takt", "exec", "presets", "pi-docs.yaml")), true);
    assert.deepEqual(JSON.parse(readFileSync(join(root, "pi-takt-bridge", "profiles.json"), "utf8")).profiles, [
      { name: "bridge", cwd: project, preset: "pi-docs" },
    ]);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("project setup surfaces an external run stored in a managed clone", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-project-clone-extension-"));
  const currentProject = join(root, "current");
  const targetProject = join(root, "target");
  const managedClone = join(root, "managed-clone");
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(currentProject);
  mkdirSync(targetProject);
  mkdirSync(managedClone);
  mkdirSync(join(root, "exec", "presets"), { recursive: true });
  mkdirSync(join(targetProject, ".takt", "clone-meta"), { recursive: true });
  writeFileSync(join(root, "exec", "presets", "pi-docs.yaml"), "name: pi-docs\nworkers: []\n", "utf8");
  writeFileSync(
    join(targetProject, ".takt", "clone-meta", "external.json"),
    JSON.stringify({ branch: "feature/demo", clonePath: managedClone }),
    "utf8",
  );
  writeOwnerlessRunningMeta(managedClone, "external-clone-run", process.pid);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(currentProject);

  try {
    await invoke(tools, "takt_project_setup", {
      profile: "external-project",
      cwd: targetProject,
      preset: "pi-docs",
    }, context);

    // Session-owned widget rule: an externally started clone run must not
    // mount the live widget; it stays reachable through explicit diagnostics.
    const lastWidgetUpdate = context.widgetUpdates.at(-1);
    assert.ok(lastWidgetUpdate === undefined || lastWidgetUpdate.widget === undefined);
    const observed = await invoke(tools, "takt_read_screen", { rows: 4 }, context);
    assert.equal(observed.details.cwd, targetProject);
    assert.equal(observed.details.status, "live");
    assert.equal(observed.details.pid, process.pid);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("forced stop reconciles stale metadata inside a managed clone", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-clone-reconcile-"));
  const currentProject = join(root, "current");
  const targetProject = join(root, "target");
  const managedClone = join(root, "managed-clone");
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(currentProject);
  mkdirSync(targetProject);
  mkdirSync(managedClone);
  mkdirSync(join(root, "exec", "presets"), { recursive: true });
  mkdirSync(join(targetProject, ".takt", "clone-meta"), { recursive: true });
  writeFileSync(join(root, "exec", "presets", "pi-docs.yaml"), "name: pi-docs\nworkers: []\n", "utf8");
  writeFileSync(
    join(targetProject, ".takt", "clone-meta", "external.json"),
    JSON.stringify({ branch: "feature/demo", clonePath: managedClone }),
    "utf8",
  );
  const metaPath = writeOwnerlessRunningMeta(managedClone, "clone-stale-run");
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(currentProject);

  try {
    await invoke(tools, "takt_project_setup", {
      profile: "external-project",
      cwd: targetProject,
      preset: "pi-docs",
    }, context);
    const result = await invoke(tools, "takt_stop", {
      profile: "external-project",
      forceObserved: true,
    }, context);

    assert.deepEqual(result.details.reconciledRuns, ["clone-stale-run"]);
    assert.equal(JSON.parse(readFileSync(metaPath, "utf8")).status, "aborted");
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("extension cleans up a failed clear before reporting the error", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-clear-failure-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  process.env.TEST_CLEAR_MODE = "fail";
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    await assert.rejects(
      () => invoke(tools, "takt_exec_prompt", {
        profile: "pi-docs",
        prompt: "clear must fail",
        preset: "never-started",
      }, context),
      /takt clear failed in/,
    );
    const lines = logLines(logPath);
    assert.equal(lines.includes("clear"), true);
    assert.equal(lines.some((line) => line.startsWith("exec:")), false);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("extension replaces an observed stale session instead of blocking fresh exec", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-stale-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "stale");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const observed = await invoke(tools, "takt_read_screen", { rows: 4 }, context);
    assert.equal(observed.details.status, "stale");

    const started = await invoke(tools, "takt_exec_prompt", {
      profile: "pi-docs",
      prompt: "replace stale",
      clear: false,
      preset: "second",
    }, context);
    assert.equal(started.details.replaced, false);

    assert.equal(logLines(logPath).includes("exec:second"), true);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("forced stop reconciles ownerless metadata without starting or killing a process", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-force-observed-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const metaPath = writeOwnerlessRunningMeta(project);
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_stop", { profile: "pi-docs", forceObserved: true }, context);
    assert.equal(result.details.stopped, false);
    assert.deepEqual(result.details.reconciledRuns, ["stale-run"]);
    const saved = JSON.parse(readFileSync(metaPath, "utf8"));
    assert.equal(saved.status, "aborted");
    assert.deepEqual(saved.resume_point, { iteration: 15 });
    assert.equal(logLines(logPath).some((line) => line.startsWith("signal:")), false);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("refresh re-attaches to a broker this Pi session does not hold", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-reattach-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  process.env.TEST_RUN_MODE = "long";
  const { tools, events } = loadExtension();
  const context = createContext(project);
  let controller;

  try {
    await events.get("session_start")?.({ reason: "startup" }, context);
    // A broker started before this extension owned the project (replaced runtime
    // or a run that survived a reload) is invisible until refresh re-attaches.
    controller = new TaktRunController({ cwd: project, command, cols: 60, rows: 8 });
    await controller.start(["run"]);
    assert.equal(controller.isRunning, true);

    // The first read triggers the re-attach; xterm replays the broker transcript
    // asynchronously, so read again once the screen has settled.
    await invoke(tools, "takt_read_screen", { rows: 8 }, context);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const screen = await invoke(tools, "takt_read_screen", { rows: 8 }, context);
    assert.equal(screen.details.status, "live");
    assert.equal(screen.details.running, true);
    assert.ok(
      screen.details.lines.some((line) => line.includes("attach-target-output")),
      String(screen.details.lines),
    );
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    if (controller) {
      try {
        await controller.dispose();
      } catch {
        // The extension may already own and stop the adopted broker.
      }
    }
    restoreEnvironment();
  }
});

test("refresh re-attach preserves a restored control stage", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-reattach-stage-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  process.env.TEST_RUN_MODE = "long";
  const { tools, events } = loadExtension();
  const context = createContext(project);
  let controller;

  try {
    await events.get("session_start")?.({ reason: "startup" }, context);
    // A manual-GO session that outlived a replaced runtime keeps its gate in the
    // broker control state. Re-attaching must not downgrade it to `running`,
    // because submitGo() only accepts `awaiting_go`.
    controller = new TaktRunController({ cwd: project, command, cols: 60, rows: 8 });
    await controller.start(["run"]);
    controller.setControlState({ stage: "awaiting_go" });
    await new Promise((resolve) => setTimeout(resolve, 300));

    await invoke(tools, "takt_read_screen", { rows: 8 }, context);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const screen = await invoke(tools, "takt_read_screen", { rows: 8 }, context);
    assert.equal(screen.details.stage, "awaiting_go");
    assert.equal(screen.details.ownership, "bridge");
    assert.equal(screen.details.running, true);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    if (controller) {
      try {
        await controller.dispose();
      } catch {
        // The extension may already own and stop the adopted broker.
      }
    }
    restoreEnvironment();
  }
});

test("extension rejects exec when task metadata reports an external live session", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-external-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  const metaPath = writeOwnerlessRunningMeta(project, "external-live-run", process.pid);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "external");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const observed = await invoke(tools, "takt_read_screen", { rows: 4 }, context);
    assert.equal(observed.details.status, "live");
    assert.equal(observed.details.stage, "external-stage");
    assert.equal(observed.details.pid, process.pid);

    const stopResult = await invoke(tools, "takt_stop", {
      profile: "pi-docs",
      forceObserved: true,
    }, context);
    assert.equal(stopResult.details.stopped, false);
    assert.equal(stopResult.details.cwd, project);
    assert.deepEqual(stopResult.details.reconciledRuns, []);
    assert.equal(JSON.parse(readFileSync(metaPath, "utf8")).status, "running");

    await assert.rejects(
      () => invoke(tools, "takt_exec_prompt", {
        profile: "pi-docs",
        prompt: "must not start",
        clear: false,
        preset: "blocked",
      }, context),
      /TAKT is already running in project \(run external-live-run, running\/live, pid \d+\); the bridge does not own that process, so stop it in the terminal or process that started it/,
    );
    assert.equal(logLines(logPath).some((line) => line.startsWith("exec:")), false);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("background status refresh does not invoke a broken task list", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-background-refresh-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none", "fail");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_set_mode", { mode: "pi" }, context);
    assert.equal(result.details.mode, "pi");

    await new Promise((resolve) => setTimeout(resolve, 2_200));
    assert.equal(
      context.notifications.some((notification) => notification.message.includes("status refresh failed")),
      false,
    );
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("external screen reads stay available when the task list is locked", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-screen-refresh-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none", "fail");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_read_screen", { rows: 4 }, context);
    assert.equal(result.details.status, "unknown");
    assert.equal(result.details.running, false);
    assert.equal(
      context.notifications.some((notification) => notification.message.includes("task list failed")),
      false,
    );
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("initial status refresh failure does not reject extension startup", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-initial-refresh-failure-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  mkdirSync(join(project, ".takt"), { recursive: true });
  writeFileSync(join(project, ".takt", "runs"), "not a directory", "utf8");
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    const result = await invoke(tools, "takt_set_mode", { mode: "pi" }, context);
    assert.equal(result.details.mode, "pi");
    assert.equal(
      context.notifications.filter((notification) => notification.message.includes("status refresh failed")).length,
      1,
    );
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("repeated background refresh failures use one warning and an xN status count", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-refresh-count-"));
  const project = join(root, "project");
  mkdirSync(project);
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  writeProfile(root, project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    await invoke(tools, "takt_set_mode", { mode: "pi" }, context);
    mkdirSync(join(project, ".takt"), { recursive: true });
    writeFileSync(join(project, ".takt", "runs"), "not a directory", "utf8");

    await new Promise((resolve) => setTimeout(resolve, 4_200));
    const refreshStatuses = context.statuses.filter((status) => status.key === "pi-takt-marionette-refresh-error");
    const refreshWarnings = context.notifications.filter((notification) => notification.message.includes("status refresh failed"));
    assert.match(refreshStatuses.at(-1)?.value ?? "", /\(x2\):/);
    assert.equal(refreshWarnings.length, 1);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("a registered folder missing at load is reported and stays registered", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-missing-project-"));
  const project = join(root, "project");
  const unmounted = join(root, "external-drive");
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(project);
  mkdirSync(join(root, "exec", "presets"), { recursive: true });
  writeFileSync(join(root, "exec", "presets", "pi-docs.yaml"), "name: pi-docs\nworkers: []\n", "utf8");
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  writeProjects(root, [project, unmounted]);
  const { tools, events } = loadExtension();
  const context = createContext(project);

  try {
    await events.get("session_start")?.({ reason: "startup" }, context);

    // The dropped entry is named once with its reason instead of the project
    // stack shrinking without a message.
    const reported = context.notifications.filter((entry) => entry.message.includes(unmounted));
    assert.equal(reported.length, 1, JSON.stringify(context.notifications));
    assert.equal(reported[0].type, "warning");
    assert.match(reported[0].message, /skipped at load/);

    // The next registry save keeps the unavailable folder registered, so it
    // returns to the stack once the folder exists again.
    await invoke(tools, "takt_project_setup", {
      profile: "bridge",
      cwd: project,
      preset: "pi-docs",
    }, context);
    assert.deepEqual(readProjects(root), [project, unmounted]);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("a project registry that cannot be parsed is reported at load", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-broken-registry-"));
  const project = join(root, "project");
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  // A truncated registry, the shape an interrupted non-atomic save left behind.
  mkdirSync(join(root, "pi-takt-bridge"), { recursive: true });
  writeFileSync(join(root, "pi-takt-bridge", "projects.json"), '{\n  "version": 1,\n  "projects": [\n', "utf8");
  const { events } = loadExtension();
  const context = createContext(project);

  try {
    await events.get("session_start")?.({ reason: "startup" }, context);

    // The empty project stack is named as a load failure with its file instead
    // of passing for "no projects registered".
    const reported = context.notifications.filter((entry) => entry.message.includes("project registry load failed"));
    assert.equal(reported.length, 1, JSON.stringify(context.notifications));
    assert.equal(reported[0].type, "warning");
    assert.match(reported[0].message, /projects\.json/);
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});

test("a first run without a project registry starts without a warning", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-takt-bridge-no-registry-"));
  const project = join(root, "project");
  const logPath = join(root, "events.log");
  const command = createTaktCommand(root);
  mkdirSync(project);
  const restoreEnvironment = configureEnvironment(root, command, logPath, "none");
  const { events } = loadExtension();
  const context = createContext(project);

  try {
    await events.get("session_start")?.({ reason: "startup" }, context);

    assert.equal(
      context.notifications.some((entry) => entry.message.includes("project registry load failed")),
      false,
      JSON.stringify(context.notifications),
    );
  } finally {
    await events.get("session_shutdown")?.({ reason: "quit" }, context);
    restoreEnvironment();
  }
});
