import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const {
  defaultProjectRegistryPath,
  dedupeProjectPaths,
  loadProjectPaths,
  loadProjectPathsWithSkipped,
  normalizeProjectPath,
  saveProjectPaths,
} = await import("../lib/takt-project-registry.ts");
const { defaultProfileRegistryPath } = await import("../lib/takt-profile-registry.ts");

function readRegistry(registry) {
  return JSON.parse(readFileSync(registry, "utf8")).projects;
}

test("project and profile registries share the platform config root", () => {
  const env = process.platform === "win32" ? { APPDATA: "C:\\config" } : { XDG_CONFIG_HOME: "/config" };
  assert.equal(
    defaultProjectRegistryPath(env).replace(/projects\.json$/, ""),
    defaultProfileRegistryPath(env).replace(/profiles\.json$/, ""),
  );
});

test("project registry normalizes and deduplicates folder paths", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-"));
  const nested = join(base, "repo");
  const paths = dedupeProjectPaths([nested, `"${nested}"`]);
  assert.deepEqual(paths, [nested]);
  assert.equal(normalizeProjectPath(".", base), base);
});

test("project registry persists only normalized project paths", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-"));
  const registry = join(base, "config", "projects.json");
  const repo = join(base, "repo");
  mkdirSync(repo);
  saveProjectPaths([repo, repo], registry);
  assert.deepEqual(loadProjectPaths(registry), [repo]);
  assert.match(readFileSync(registry, "utf8"), /"version": 1/);
});

test("project registry ignores folders that were removed after registration", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-stale-"));
  const registry = join(base, "config", "projects.json");
  const existing = join(base, "existing");
  const removed = join(base, "removed");
  mkdirSync(existing);
  mkdirSync(join(base, "config"));
  writeFileSync(
    registry,
    JSON.stringify({ version: 1, projects: [existing, removed] }),
    "utf8",
  );

  assert.deepEqual(loadProjectPaths(registry), [existing]);
  assert.deepEqual(loadProjectPathsWithSkipped(registry), { paths: [existing], skipped: [removed] });
});

test("project registry keeps a temporarily missing folder registered across a save", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-preserved-"));
  const registry = join(base, "config", "projects.json");
  const existing = join(base, "existing");
  const unmounted = join(base, "unmounted");
  mkdirSync(existing);
  mkdirSync(unmounted);
  saveProjectPaths([existing, unmounted], registry);

  // The registered folder goes away (drive unmounted, checkout renamed) and is
  // therefore dropped from the loaded project stack.
  rmSync(unmounted, { recursive: true, force: true });
  const loaded = loadProjectPathsWithSkipped(registry);
  assert.deepEqual(loaded, { paths: [existing], skipped: [unmounted] });

  // The bridge saves the loaded stack plus the skipped entries, so the next
  // write does not permanently erase the registration.
  saveProjectPaths([...loaded.paths, ...loaded.skipped], registry);
  assert.deepEqual(readRegistry(registry), [existing, unmounted]);

  // Once the folder is available again it is back on the stack.
  mkdirSync(unmounted);
  assert.deepEqual(loadProjectPaths(registry), [existing, unmounted]);
});

test("project registry prunes a folder the operator explicitly removed", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-pruned-"));
  const registry = join(base, "config", "projects.json");
  const existing = join(base, "existing");
  const removed = join(base, "removed");
  mkdirSync(existing);
  mkdirSync(removed);
  saveProjectPaths([existing, removed], registry);

  // An explicit removal saves the remaining stack without the removed folder,
  // which still exists on disk and is therefore not a skipped entry.
  saveProjectPaths([existing], registry);
  assert.deepEqual(readRegistry(registry), [existing]);
});

test("project registry treats malformed JSON as empty", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-invalid-"));
  const registry = join(base, "config", "projects.json");
  mkdirSync(join(base, "config"));
  writeFileSync(registry, "{", "utf8");

  assert.deepEqual(loadProjectPaths(registry), []);
  assert.deepEqual(loadProjectPathsWithSkipped(registry), { paths: [], skipped: [] });
});
