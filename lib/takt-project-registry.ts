import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { configRoot } from "./takt-config-path.ts";
import { loadJsonRegistry, saveJsonRegistryEntries } from "./takt-json-registry.ts";

const REGISTRY_FILE = "projects.json";

export function normalizeProjectPath(value: string, baseCwd = process.cwd()): string {
  const trimmed = value.trim().replace(/^"(.*)"$/, "$1");
  if (!trimmed) {
    throw new Error("TAKT project path must not be empty");
  }
  return resolve(baseCwd, trimmed);
}

export function projectPathKey(cwd: string): string {
  const normalized = resolve(cwd).replace(/[\\/]$/, "");
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

export function dedupeProjectPaths(paths: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const path of paths) {
    const normalized = normalizeProjectPath(path);
    const key = projectPathKey(normalized);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(normalized);
    }
  }
  return result;
}

export function defaultProjectRegistryPath(env: NodeJS.ProcessEnv = process.env): string {
  // Stable data directory: see takt-profile-registry.ts — stays
  // "pi-takt-bridge" across the pi-takt-marionette rename so registered
  // projects survive upgrades.
  return join(configRoot(env), "pi-takt-bridge", REGISTRY_FILE);
}

export interface ProjectPathLoadResult {
  /** Registered folders that exist, normalized and deduplicated. */
  paths: string[];
  /** Registered folders that do not exist right now, in registry order. */
  skipped: string[];
  /**
   * Set when `projects.json` exists but could not be used; it names the file.
   * An empty stack is then a load failure instead of a registry without
   * projects, so callers report it rather than staying silent.
   */
  failure?: string;
}

/**
 * Load the registry and keep the entries that were dropped because their folder
 * is missing (moved, renamed, deleted, or on an unmounted drive). Callers report
 * `skipped` and keep it registered instead of erasing it on the next save.
 * A registry that exists but cannot be parsed is reported through `failure`:
 * a truncated or hand-edited file must not look like an empty project stack.
 */
export function loadProjectPathsWithSkipped(
  filePath = defaultProjectRegistryPath(),
): ProjectPathLoadResult {
  const { entries, failure } = loadJsonRegistry(filePath, "projects");
  if (failure) {
    return { paths: [], skipped: [], failure };
  }
  let registered: string[];
  try {
    registered = dedupeProjectPaths(entries.filter((value): value is string => typeof value === "string"));
  } catch (error) {
    // A bad entry must not keep Pi from starting, but it is still named.
    return {
      paths: [],
      skipped: [],
      failure: `${filePath} has an unusable project entry: ${errorMessage(error)}`,
    };
  }
  const result: ProjectPathLoadResult = { paths: [], skipped: [] };
  for (const projectPath of registered) {
    if (existsSync(projectPath)) {
      result.paths.push(projectPath);
    } else {
      result.skipped.push(projectPath);
    }
  }
  return result;
}

export function loadProjectPaths(filePath = defaultProjectRegistryPath()): string[] {
  return loadProjectPathsWithSkipped(filePath).paths;
}

export function saveProjectPaths(paths: readonly string[], filePath = defaultProjectRegistryPath()): void {
  const normalized = dedupeProjectPaths(paths);
  saveJsonRegistryEntries(filePath, "projects", normalized);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
