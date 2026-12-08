import { isTaktExecStage } from "./takt-exec-stage.ts";
import { renderTaktWorkflowProgress } from "./takt-progress.ts";
import { elideMiddle, truncateTail } from "./takt-live-panel.ts";
import { t, type MessageKey } from "./takt-i18n.ts";
import { formatTaktLastExit, type TaktRunLogDiagnostics, type TaktRunSnapshot, type TaktSessionStatus, type TaktSummary } from "./takt-types.ts";

const DEFAULT_WIDTH = 96;
const MAX_LOG_DETAIL_PARTS = 4;

/** Localize the plain session-state word; the run slug/task and identifiers stay verbatim. */
const SESSION_STATUS_KEYS: Record<TaktSessionStatus, MessageKey> = {
  live: "liveState",
  stale: "staleState",
  completed: "completedState",
  unknown: "unknownState",
};

export function renderTaktWidget(summary: TaktSummary, width = DEFAULT_WIDTH): string[] | undefined {
  const hasSomethingToShow = summary.running + summary.pending + summary.blocked + summary.failed + summary.stale > 0;
  if (!hasSomethingToShow) {
    return undefined;
  }

  const marker = summary.stale > 0 || summary.failed > 0 ? "⚠" : "●";
  const lines = [
    `TAKT ${marker} ${summary.running} running · ${summary.pending} pending · ${summary.blocked} blocked`,
  ];

  const activeRuns = summary.runs.filter((run) => run.status === "running" || run.status === "stale").slice(0, 2);
  for (const run of activeRuns) {
    lines.push(renderRunLine(run, width));
  }
  if (summary.failed > 0 && summary.lastError) {
    lines.push(`↳ failed: ${truncateTail(summary.lastError, Math.max(20, width - 12))}`);
  }
  return lines;
}

export function renderTaktDetails(summary: TaktSummary): string[] {
  const lines = [
    t("statusTitle"),
    t("statusProject", { cwd: summary.cwd }),
    t("statusRunning", { n: summary.running }),
    t("statusPending", { n: summary.pending }),
    t("statusBlocked", { n: summary.blocked }),
    t("statusFailed", { n: summary.failed }),
    t("statusCompleted", { n: summary.completed }),
  ];

  lines.push(t("statusSession", { status: t(SESSION_STATUS_KEYS[summary.status]) }));
  const activeRun = summary.runs.find((run) =>
    run.status === "running" || run.status === "stale" ||
    run.sessionStatus === "live" || run.sessionStatus === "stale",
  );
  // While a bridge-owned PTY is preparing there is no run metadata yet; the exec
  // stage is the only progress signal, and renderTaktWorkflowProgress() keeps run
  // metadata in front of it and ignores stages outside the bridge ladder.
  const bridgeStage = isTaktExecStage(summary.stage) ? summary.stage : undefined;
  const progress = renderTaktWorkflowProgress({ run: activeRun, bridgeStage });
  if (progress) {
    lines.push(progress);
  }
  if (summary.pid !== undefined) {
    lines.push(t("statusPid", { pid: summary.pid }));
  }
  if (summary.stage) {
    lines.push(t("statusStage", { stage: summary.stage }));
  }
  if (summary.lastExit) {
    lines.push(t("statusLastExit", { exit: formatTaktLastExit(summary.lastExit) }));
  }

  const diagnosticRun = summary.runs.find((run) =>
    run.status === "running" || run.status === "stale" || run.status === "failed",
  );
  const logDetails = renderLogDetails(diagnosticRun?.logDiagnostics);
  if (logDetails) {
    lines.push(logDetails);
  }

  if (summary.runs.length === 0) {
    lines.push(t("statusRunsNone"));
  } else {
    lines.push(t("statusRuns"));
    for (const run of summary.runs.slice(0, 8)) {
      const step = run.currentStep ? ` · ${t("stepLabel", { step: run.currentStep })}` : "";
      lines.push(`- ${t(SESSION_STATUS_KEYS[run.sessionStatus])}: ${run.task}${step}`);
    }
  }
  if (summary.lastError) {
    lines.push(t("statusLastError", { error: summary.lastError }));
  }
  return lines;
}

function renderLogDetails(logDiagnostics: TaktRunLogDiagnostics | undefined): string | undefined {
  if (!logDiagnostics) {
    return undefined;
  }
  if (!logDiagnostics.available) {
    const malformed = logDiagnostics.skippedLines ? ` · ${t("logMalformed", { n: logDiagnostics.skippedLines })}` : "";
    if (logDiagnostics.reason === "no_logs") {
      return `${t("logDetails", { detail: t("logNoLogs") })}${malformed}`;
    }
    return `${t("logDetails", { detail: t("logUnavailable", { reason: logDiagnostics.reason }) })}${malformed}`;
  }

  const parts: string[] = [];
  if (logDiagnostics.step) {
    parts.push(t("stepLabel", { step: logDiagnostics.step }));
  }
  if (logDiagnostics.phase) {
    parts.push(t("logPhase", { phase: logDiagnostics.phase }));
  }
  if (logDiagnostics.workers) {
    parts.push(t("logWorkers", { done: logDiagnostics.workers.done, total: logDiagnostics.workers.total }));
  }
  if (logDiagnostics.eventType) {
    parts.push(logDiagnostics.eventType.replaceAll("_", " "));
  }
  if (logDiagnostics.status) {
    parts.push(logDiagnostics.status);
  }
  // Reserve a slot for the error excerpt so the cap never drops the only
  // failure evidence when the other diagnostic parts fill the line.
  const errorPart = logDiagnostics.message ? t("logError", { message: logDiagnostics.message }) : undefined;
  if (parts.length === 0 && !errorPart) {
    return t("logDetails", { detail: t("logNoRecentEvents") });
  }
  const cappedParts = parts.slice(0, errorPart ? MAX_LOG_DETAIL_PARTS - 1 : MAX_LOG_DETAIL_PARTS);
  if (errorPart) {
    cappedParts.push(errorPart);
  }
  return t("logDetails", { detail: cappedParts.join(" · ") });
}

function renderRunLine(run: TaktRunSnapshot, width: number): string {
  const prefix = `↳ ${run.sessionStatus}: `;
  const stepWidth = run.currentStep ? Math.max(0, Math.round(width * 0.25)) : 0;
  const taskWidth = Math.max(0, width - prefix.length - stepWidth);
  const task = elideMiddle(run.task, taskWidth);
  const stepText = run.currentStep ? ` · ${elideMiddle(run.currentStep, stepWidth)}` : "";
  return `${prefix}${task}${stepText}`;
}
