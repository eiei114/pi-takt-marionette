export type TaktLang = "en" | "ja";

let currentLang: TaktLang = "en";

/** Widget UI language; English by default, Japanese when configured. */
export function taktLang(): TaktLang {
  return currentLang;
}

export function setTaktLang(lang: TaktLang): TaktLang {
  currentLang = lang === "ja" ? "ja" : "en";
  return currentLang;
}

export function toggleTaktLang(): TaktLang {
  setTaktLang(currentLang === "ja" ? "en" : "ja");
  return currentLang;
}

export type MessageKey =
  | "modePi"
  | "modeTakt"
  | "modeAuto"
  | "modeCycleHint"
  | "noActiveSessions"
  | "headerSessions"
  | "runningCount"
  | "doneCount"
  | "startingCount"
  | "clearingStep"
  | "startingStep"
  | "waitingPromptStep"
  | "pastingPromptStep"
  | "sendingGoStep"
  | "staleState"
  | "observedState"
  | "workingState"
  | "doneState"
  | "failedState"
  | "liveState"
  | "completedState"
  | "unknownState"
  | "statusTitle"
  | "statusProject"
  | "statusRunning"
  | "statusPending"
  | "statusBlocked"
  | "statusFailed"
  | "statusCompleted"
  | "statusSession"
  | "statusPid"
  | "statusStage"
  | "statusLastExit"
  | "statusRuns"
  | "statusRunsNone"
  | "statusLastError"
  | "stepLabel"
  | "logDetails"
  | "logNoLogs"
  | "logUnavailable"
  | "logNoRecentEvents"
  | "logMalformed"
  | "logPhase"
  | "logWorkers"
  | "logError";

const MESSAGES: Record<TaktLang, Record<MessageKey, string>> = {
  en: {
    modePi: "⌨️ You are typing in Pi · TAKT runs beside you",
    modeTakt: "⌨️ You are typing into TAKT",
    modeAuto: "🤖 Autopilot on — Pi watches TAKT and answers follow-ups",
    modeCycleHint: "cycle: {shortcut} or /takt:mode",
    noActiveSessions: "🎭 TAKT · no active sessions",
    headerSessions: "🎭 TAKT · {count} session{plural} · {detail}",
    runningCount: "{n} running",
    doneCount: "{n} done",
    startingCount: "starting",
    clearingStep: "clearing previous session",
    startingStep: "starting…",
    waitingPromptStep: "waiting for prompt",
    pastingPromptStep: "pasting prompt ({chars} chars)",
    sendingGoStep: "sending /go",
    staleState: "stale",
    observedState: "observed (not bridge-owned)",
    workingState: "working",
    doneState: "done",
    failedState: "failed",
    liveState: "live",
    completedState: "completed",
    unknownState: "unknown",
    statusTitle: "TAKT status",
    statusProject: "project: {cwd}",
    statusRunning: "running: {n}",
    statusPending: "pending: {n}",
    statusBlocked: "blocked: {n}",
    statusFailed: "failed: {n}",
    statusCompleted: "completed: {n}",
    statusSession: "session: {status}",
    // `pid` and `stage` are machine identifiers and stay untranslated in every language.
    statusPid: "pid: {pid}",
    statusStage: "stage: {stage}",
    statusLastExit: "last exit: {exit}",
    statusRuns: "runs:",
    statusRunsNone: "runs: none",
    statusLastError: "last error: {error}",
    stepLabel: "step {step}",
    logDetails: "log details: {detail}",
    logNoLogs: "no logs",
    logUnavailable: "unavailable ({reason})",
    logNoRecentEvents: "no recent events",
    logMalformed: "{n} malformed",
    logPhase: "phase {phase}",
    logWorkers: "workers {done}/{total}",
    logError: "error: {message}",
  },
  ja: {
    modePi: "⌨️ Piに入力中 · TAKTは横で実行中",
    modeTakt: "⌨️ TAKTへ入力中",
    modeAuto: "🤖 自動操縦ON — PiがTAKTのフォローアップに応答",
    modeCycleHint: "サイクル: {shortcut} / /takt:mode",
    noActiveSessions: "🎭 TAKT · 動いているセッションなし",
    headerSessions: "🎭 TAKT · {count}セッション · {detail}",
    runningCount: "実行{n}",
    doneCount: "完了{n}",
    startingCount: "起動中",
    clearingStep: "前回セッション停止中",
    startingStep: "起動中…",
    waitingPromptStep: "プロンプト待ち",
    pastingPromptStep: "プロンプト貼付中 ({chars}文字)",
    sendingGoStep: "/go 送信中",
    staleState: "無応答",
    observedState: "観測 (bridge 管理外)",
    workingState: "処理中",
    doneState: "完了",
    failedState: "失敗",
    liveState: "稼働中",
    completedState: "完了",
    unknownState: "不明",
    statusTitle: "TAKT ステータス",
    statusProject: "プロジェクト: {cwd}",
    statusRunning: "実行中: {n}",
    statusPending: "待機: {n}",
    statusBlocked: "ブロック: {n}",
    statusFailed: "失敗: {n}",
    statusCompleted: "完了: {n}",
    statusSession: "セッション: {status}",
    statusPid: "pid: {pid}",
    statusStage: "stage: {stage}",
    statusLastExit: "最終終了: {exit}",
    statusRuns: "実行一覧:",
    statusRunsNone: "実行一覧: なし",
    statusLastError: "最終エラー: {error}",
    stepLabel: "ステップ {step}",
    logDetails: "ログ詳細: {detail}",
    logNoLogs: "ログなし",
    logUnavailable: "利用不可 ({reason})",
    logNoRecentEvents: "最近のイベントなし",
    logMalformed: "不正 {n}件",
    logPhase: "フェーズ {phase}",
    logWorkers: "ワーカー {done}/{total}",
    logError: "エラー: {message}",
  },
};

/** Format one widget message for the active language. `{placeholders}` interpolate params. */
export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  let message = MESSAGES[taktLang()][key];
  for (const [name, value] of Object.entries(params)) {
    message = message.replaceAll(`{${name}}`, String(value));
  }
  return message;
}
