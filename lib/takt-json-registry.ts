import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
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
  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (error) {
    // Only a missing file is a first run. Any other read error (a parent
    // directory that denies traversal, a permission change, an I/O error) means
    // an existing registry could not be read, so it must not look absent.
    if (isMissingFile(error)) {
      return { entries: [] };
    }
    return { entries: [], failure: `${filePath} is not readable: ${errorMessage(error)}` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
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
    // Keep the mode of the registry being replaced: renaming a fresh temporary
    // file over a `0600` registry would otherwise widen it to the umask default.
    const mode = existingFileMode(filePath);
    writeFileSync(
      temporaryPath,
      `${JSON.stringify({ version: 1, [key]: entries }, null, 2)}\n`,
      mode === undefined ? "utf8" : { encoding: "utf8", mode },
    );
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

function isMissingFile(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === "ENOENT";
}

/** The mode of the registry on disk, or `undefined` when it does not exist yet. */
function existingFileMode(filePath: string): number | undefined {
  try {
    return statSync(filePath).mode & 0o777;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
