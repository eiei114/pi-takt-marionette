import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface JsonRegistryLoadResult {
  /** Parsed entries, empty when the file is absent or unusable. */
  entries: unknown[];
  /**
   * Set when the registry file exists but could not be read or parsed. It names
   * the file so callers can report a broken registry instead of presenting it as
   * an empty one. An absent file is a first run and stays silent.
   */
  failure?: string;
}

export function loadJsonRegistry(filePath: string, key: string): JsonRegistryLoadResult {
  if (!existsSync(filePath)) {
    return { entries: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    return { entries: [], failure: `${filePath} is not readable JSON: ${errorMessage(error)}` };
  }
  if (!isRecord(parsed) || !Array.isArray(parsed[key])) {
    return { entries: [], failure: `${filePath} has no "${key}" array` };
  }
  return { entries: parsed[key] };
}

/**
 * Replace the registry atomically: a full file is written next to the target and
 * renamed over it, so a crash, a full disk, or a killed Pi during the write
 * cannot leave a truncated registry behind. Same pattern as `takt-state.ts` and
 * `takt-task-queue.ts`.
 */
export function saveJsonRegistryEntries(filePath: string, key: string, entries: readonly unknown[]): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    writeFileSync(temporaryPath, `${JSON.stringify({ version: 1, [key]: entries }, null, 2)}\n`, "utf8");
    renameSync(temporaryPath, filePath);
  } finally {
    // Drop the partial temporary file when the write or the rename failed. The
    // existing registry is never removed as a fallback, and a cleanup failure
    // must not mask the save error the caller reports.
    try {
      rmSync(temporaryPath, { force: true });
    } catch {
      // A leftover sibling file does not affect what the registry load reads.
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
