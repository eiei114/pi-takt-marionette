import assert from "node:assert/strict";
import test from "node:test";

const { renderTaktDetails, renderTaktWidget } = await import("../lib/takt-widget.ts");
const { truncateTail } = await import("../lib/takt-live-panel.ts");
const { setTaktLang } = await import("../lib/takt-i18n.ts");
const { visibleWidth } = await import("@earendil-works/pi-tui");

// Pin the widget language so the English assertions below never depend on module
// state left by another test file; the Japanese overlay is asserted explicitly.
setTaktLang("en");

const summary = {
  cwd: "C:/workspace",
  status: "live",
  running: 2,
  pending: 3,
  blocked: 1,
  failed: 0,
  completed: 2,
  stale: 0,
  runs: [
    { slug: "one", task: "Implement ACP bridge", workflow: "default", status: "running", sessionStatus: "live", currentStep: "tests" },
    { slug: "two", task: "Update docs", workflow: "default", status: "running", sessionStatus: "live" },
  ],
};

test("widget renders a compact multi-run summary", () => {
  assert.deepEqual(renderTaktWidget(summary), [
    "TAKT ● 2 running · 3 pending · 1 blocked",
    "↳ live: Implement ACP bridge · tests",
    "↳ live: Update docs",
  ]);
});

test("status details include workflow progress when metadata exposes a current step", () => {
  const lines = renderTaktDetails({
    ...summary,
    runs: [{
      ...summary.runs[0],
      workflowSteps: ["plan", "tests", "review"],
      phase: 2,
      currentIteration: 1,
    }],
  });

  assert.ok(lines.some((line) => /\[[#]*>/.test(line)));
  assert.ok(lines.some((line) => line.includes("2/3 step: tests")));
});

test("status details show the bridge ladder while a PTY is preparing", () => {
  const expected = {
    clearing: "1/6 stage clearing",
    starting: "2/6 stage starting",
    waiting_prompt: "3/6 stage waiting prompt",
    pasting: "4/6 stage pasting",
    sending_go: "5/6 stage sending go",
  };

  for (const [stage, detail] of Object.entries(expected)) {
    const lines = renderTaktDetails({ ...summary, runs: [], stage });
    const line = lines.find((candidate) => candidate.startsWith("bridge "));
    assert.match(line ?? "", new RegExp(`\\[[#>-]+\\] ${detail}$`), `stage ${stage}`);
    // The machine identifier line stays; the progress line only adds position.
    assert.ok(lines.includes(`stage: ${stage}`), `stage ${stage}`);
  }
});

test("status details keep run workflow progress ahead of the bridge stage", () => {
  const lines = renderTaktDetails({
    ...summary,
    stage: "waiting_prompt",
    runs: [{
      ...summary.runs[0],
      workflowSteps: ["plan", "tests", "review"],
      currentStep: "tests",
    }],
  });

  assert.ok(lines.some((line) => line.startsWith("flow default ")));
  assert.ok(!lines.some((line) => line.startsWith("bridge ")));
});

test("status details print no progress line for stages outside the bridge ladder", () => {
  for (const stage of ["waiting_go", "completed", "not-a-stage"]) {
    const lines = renderTaktDetails({ ...summary, runs: [], stage });
    assert.ok(!lines.some((line) => line.startsWith("bridge ")), `stage ${stage}`);
    assert.ok(!lines.some((line) => /\[[#>-]+\]/.test(line)), `stage ${stage}`);
  }
});

test("workflow rows show their resolved source layer", () => {
  const builtin = renderTaktDetails({
    ...summary,
    runs: [{ ...summary.runs[0], workflow: "dual", workflowSource: "builtin" }],
  });
  assert.ok(builtin.some((line) => line.includes("flow dual · builtin")));

  const project = renderTaktDetails({
    ...summary,
    runs: [{ ...summary.runs[0], workflow: "dual", workflowSource: "project" }],
  });
  assert.ok(project.some((line) => line.includes("flow dual ")));
  assert.ok(project.some((line) => line.includes("flow dual · project")));
});

test("idle widget is cleared and details remain available", () => {
  const idle = { ...summary, running: 0, pending: 0, blocked: 0, failed: 0, stale: 0, runs: [] };
  assert.equal(renderTaktWidget(idle), undefined);
  assert.deepEqual(renderTaktDetails(idle).slice(0, 7), [
    "TAKT status",
    "project: C:/workspace",
    "running: 0",
    "pending: 0",
    "blocked: 0",
    "failed: 0",
    "completed: 2",
  ]);
});

test("widget reports failures without embedding controls", () => {
  const failed = {
    ...summary,
    running: 0,
    pending: 0,
    blocked: 0,
    failed: 1,
    stale: 1,
    status: "stale",
    lastError: "provider unavailable",
    runs: [{ slug: "bad", task: "Retry me", workflow: "default", status: "stale", sessionStatus: "stale" }],
  };
  const lines = renderTaktWidget(failed);
  assert.equal(lines[0], "TAKT ⚠ 0 running · 0 pending · 0 blocked");
  assert.match(lines.at(-1), /provider unavailable/);
  assert.ok(lines.every((line) => !line.includes("Enter") && !line.includes("retry")));
});

test("status details render bounded log diagnostics for active runs", () => {
  const lines = renderTaktDetails({
    ...summary,
    runs: [{
      ...summary.runs[0],
      status: "running",
      logDiagnostics: {
        available: true,
        step: "implement",
        phase: "execute",
        workers: { done: 1, total: 2 },
        eventType: "phase_start",
      },
    }],
  });

  assert.ok(lines.some((line) => line.startsWith("log details: step implement")));
  assert.ok(lines.some((line) => line.includes("workers 1/2")));
});

test("status details show sanitized error excerpts and unavailable log reasons", () => {
  const failed = renderTaktDetails({
    ...summary,
    runs: [{
      ...summary.runs[0],
      status: "failed",
      logDiagnostics: {
        available: true,
        eventType: "step_failed",
        message: "provider unavailable",
      },
    }],
  });
  assert.ok(failed.some((line) => line.includes("log details:") && line.includes("error: provider unavailable")));

  const missing = renderTaktDetails({
    ...summary,
    runs: [{
      ...summary.runs[0],
      status: "stale",
      logDiagnostics: { available: false, reason: "no_logs" },
    }],
  });
  assert.ok(missing.some((line) => line.includes("log details: no logs")));
});

test("status details keep the error excerpt when all six diagnostic fields fill the cap", () => {
  const lines = renderTaktDetails({
    ...summary,
    runs: [{
      ...summary.runs[0],
      status: "failed",
      logDiagnostics: {
        available: true,
        step: "implement",
        phase: "judge",
        workers: { done: 1, total: 2 },
        eventType: "step_failed",
        status: "failed",
        message: "provider unavailable",
      },
    }],
  });

  const line = lines.find((candidate) => candidate.startsWith("log details:"));
  assert.ok(line, "log details line is present");
  assert.ok(line.includes("error: provider unavailable"));
  // The non-error order stays stable and the joined-part cap still holds.
  assert.ok(line.startsWith("log details: step implement · phase judge · workers 1/2 · "));
  assert.ok(line.slice("log details: ".length).split(" · ").length <= 4);
});

test("status details localise labels and state words under /takt:lang ja", () => {
  setTaktLang("ja");
  try {
    const lines = renderTaktDetails({
      ...summary,
      status: "live",
      pid: 4321,
      stage: "running",
      lastExit: { code: 0, signal: 15 },
      runs: [{
        ...summary.runs[0],
        status: "running",
        logDiagnostics: { available: false, reason: "no_logs", skippedLines: 2 },
      }],
    });

    // Labels and plain state words follow the active language.
    assert.ok(lines.includes("TAKT ステータス"));
    assert.ok(lines.includes("プロジェクト: C:/workspace"));
    assert.ok(lines.includes("実行中: 2"));
    assert.ok(lines.includes("セッション: 稼働中"));
    assert.ok(lines.some((line) => line.startsWith("- 稼働中: Implement ACP bridge")));
    assert.ok(lines.some((line) => line.includes("ログ詳細: ログなし") && line.includes("不正 2件")));

    // Machine identifiers stay verbatim even under Japanese.
    assert.ok(lines.includes("pid: 4321"));
    assert.ok(lines.includes("stage: running"));
    assert.ok(lines.some((line) => line.includes("最終終了: code=0 signal=15")));
  } finally {
    setTaktLang("en");
  }
});

test("widget stays summary-only and does not render log details", () => {
  const withDiagnostics = {
    ...summary,
    runs: [{
      ...summary.runs[0],
      logDiagnostics: {
        available: true,
        step: "implement",
        message: "secret should not appear in widget",
      },
    }],
  };
  const lines = renderTaktWidget(withDiagnostics);
  assert.ok(lines.every((line) => !line.includes("log details")));
  assert.ok(lines.every((line) => !line.includes("secret should not appear")));
});

const failedSummary = (lastError) => ({
  ...summary,
  running: 0,
  pending: 0,
  blocked: 0,
  failed: 1,
  stale: 0,
  status: "failed",
  lastError,
  runs: [],
});

const FAILURE_PREFIX = "↳ failed: ";

function failureText(lines) {
  const line = lines.at(-1);
  assert.ok(line.startsWith(FAILURE_PREFIX));
  return line.slice(FAILURE_PREFIX.length);
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const graphemesOf = (value) => Array.from(segmenter.segment(value), ({ segment }) => segment);

test("failure line truncates long ASCII errors by columns with a trailing ellipsis", () => {
  const width = 40;
  const budget = width - 12;
  const text = failureText(renderTaktWidget(
    failedSummary("provider unavailable because the remote endpoint closed the connection"),
    width,
  ));
  assert.ok(text.endsWith("…"));
  assert.ok(text.startsWith("provider unavailable"));
  assert.ok(visibleWidth(text) <= budget);
});

test("failure line counts CJK characters as two columns", () => {
  const width = 40;
  const budget = width - 12;
  const text = failureText(renderTaktWidget(
    failedSummary("プロバイダーが利用できません。しばらく待って再試行してください。"),
    width,
  ));
  assert.ok(text.endsWith("…"));
  assert.ok(visibleWidth(text) <= budget, `visibleWidth ${visibleWidth(text)} exceeds ${budget}`);
  assert.ok(!LONE_SURROGATE.test(text));
});

test("failure line never splits an emoji ZWJ sequence", () => {
  const family = "👨‍👩‍👧‍👦";
  const width = 40;
  const budget = width - 12;
  const text = failureText(renderTaktWidget(failedSummary(family.repeat(20)), width));
  assert.ok(text.endsWith("…"));
  assert.ok(visibleWidth(text) <= budget);
  assert.ok(!LONE_SURROGATE.test(text));
  const body = text.slice(0, -1);
  assert.ok(body.length > 0);
  assert.ok(graphemesOf(body).every((grapheme) => grapheme === family));
});

test("failure line keeps combining marks attached to their base character", () => {
  const width = 40;
  const budget = width - 12;
  const text = failureText(renderTaktWidget(failedSummary("e\u0301".repeat(40)), width));
  assert.ok(text.endsWith("…"));
  assert.ok(visibleWidth(text) <= budget);
  const body = text.slice(0, -1);
  assert.ok(body.length > 0);
  assert.ok(graphemesOf(body).every((grapheme) => grapheme === "e\u0301"));
});

test("very narrow terminals keep the 20-column floor for the failure line", () => {
  const text = failureText(renderTaktWidget(
    failedSummary("プロバイダーが利用できません。しばらく待って再試行してください。"),
    10,
  ));
  assert.ok(text.endsWith("…"));
  assert.ok(visibleWidth(text) <= 20);
});

test("truncateTail respects tiny column budgets without splitting graphemes", () => {
  assert.equal(truncateTail("漢字", 0), "…");
  assert.equal(truncateTail("漢字", 1), "…");
  assert.equal(truncateTail("漢字", 2), "…");
  assert.equal(truncateTail("漢字", 3), "漢…");
  assert.equal(truncateTail("ab", 2), "ab");
  assert.equal(truncateTail("abc", 2), "a…");
  assert.equal(truncateTail("👨‍👩‍👧‍👦x", 2), "…");
  assert.equal(truncateTail("👨‍👩‍👧‍👦xy", 3), "👨‍👩‍👧‍👦…");
});
