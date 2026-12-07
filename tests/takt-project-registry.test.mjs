import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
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

function temporaryFiles(directory) {
  return readdirSync(directory).filter((name) => name.endsWith(".tmp"));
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

test("project registry reports malformed JSON instead of reading it as empty", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-invalid-"));
  const registry = join(base, "config", "projects.json");
  mkdirSync(join(base, "config"));
  writeFileSync(registry, "{", "utf8");

  const loaded = loadProjectPathsWithSkipped(registry);
  assert.deepEqual(loaded.paths, []);
  assert.deepEqual(loaded.skipped, []);
  assert.ok(loaded.failure?.includes(registry), loaded.failure);
  assert.match(loaded.failure, /not readable JSON/);
  assert.deepEqual(loadProjectPaths(registry), []);

  // A registry that parses but lost its `projects` array is reported too, so it
  // cannot pass for a registry without registrations.
  writeFileSync(registry, JSON.stringify({ version: 1 }), "utf8");
  const shaped = loadProjectPathsWithSkipped(registry);
  assert.deepEqual(shaped.paths, []);
  assert.ok(shaped.failure?.includes(registry), shaped.failure);
  assert.match(shaped.failure, /projects/);
});

test("project registry stays silent when no registry was written yet", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-absent-"));
  const registry = join(base, "config", "projects.json");

  // A first run has no registry file at all, which is not a load failure.
  assert.deepEqual(loadProjectPathsWithSkipped(registry), { paths: [], skipped: [] });
  assert.deepEqual(loadProjectPaths(registry), []);
});

test("project registry reports a registry truncated by an interrupted save", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-truncated-"));
  const config = join(base, "config");
  const registry = join(config, "projects.json");
  const first = join(base, "first");
  const second = join(base, "second");
  mkdirSync(first);
  mkdirSync(second);
  saveProjectPaths([first, second], registry);

  // What a killed Pi or a full disk left behind before the write went atomic:
  // a half-written file that used to load as "no projects registered".
  const complete = readFileSync(registry, "utf8");
  writeFileSync(registry, complete.slice(0, Math.floor(complete.length / 2)), "utf8");

  const loaded = loadProjectPathsWithSkipped(registry);
  assert.deepEqual(loaded.paths, []);
  assert.ok(loaded.failure?.includes(registry), loaded.failure);

  // The next successful save rewrites a complete registry and leaves no
  // temporary file behind.
  saveProjectPaths([first, second], registry);
  assert.deepEqual(loadProjectPathsWithSkipped(registry), { paths: [first, second], skipped: [] });
  assert.deepEqual(temporaryFiles(config), []);
});

test("project registry save is atomic and leaves no temporary file behind", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-atomic-"));
  const config = join(base, "config");
  const registry = join(config, "projects.json");
  const repo = join(base, "repo");
  mkdirSync(repo);

  saveProjectPaths([repo], registry);
  saveProjectPaths([repo], registry);

  assert.deepEqual(readdirSync(config), ["projects.json"]);
  assert.deepEqual(readRegistry(registry), [repo]);
  // Same shape as before the write went atomic: two-space JSON, trailing newline.
  assert.equal(readFileSync(registry, "utf8"), `${JSON.stringify({ version: 1, projects: [repo] }, null, 2)}\n`);
});

test("a failed registry save keeps the previous registrations readable", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-failed-save-"));
  const config = join(base, "config");
  // A name long enough that the sibling temporary file exceeds the filesystem
  // name limit, so the save fails halfway the way an interrupted write does.
  const registry = join(config, `${"p".repeat(240)}.json`);
  const repo = join(base, "repo");
  mkdirSync(config);
  mkdirSync(repo);
  writeFileSync(registry, JSON.stringify({ version: 1, projects: [repo] }, null, 2), "utf8");

  assert.throws(() => saveProjectPaths([repo, base], registry));

  // The registry that was already on disk is untouched and still loads, and the
  // interrupted save cleaned up after itself.
  assert.deepEqual(loadProjectPaths(registry), [repo]);
  assert.deepEqual(temporaryFiles(config), []);
});

test("a failed registry replace does not delete the existing registry", () => {
  const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-failed-replace-"));
  const config = join(base, "config");
  const registry = join(config, "projects.json");
  const repo = join(base, "repo");
  mkdirSync(repo);
  // The replace target cannot hold a file, so `renameSync` over it fails.
  mkdirSync(join(registry, "registered"), { recursive: true });
  writeFileSync(join(registry, "registered", "projects.json"), "{\"version\":1}", "utf8");

  assert.throws(() => saveProjectPaths([repo], registry));

  // Only the temporary file goes away: the target is not removed as a fallback.
  assert.deepEqual(readdirSync(config), ["projects.json"]);
  assert.deepEqual(readdirSync(registry), ["registered"]);
  assert.deepEqual(temporaryFiles(config), []);
});

test(
  "a registry directory that denies access is reported instead of looking absent",
  { skip: process.platform === "win32" || process.getuid?.() === 0 },
  () => {
    const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-denied-"));
    const config = join(base, "config");
    const registry = join(config, "projects.json");
    mkdirSync(config);
    writeFileSync(registry, JSON.stringify({ version: 1, projects: [base] }), "utf8");

    // `existsSync` and any stat would report the file as missing here, so the
    // loader must fall back to the read error instead of a silent empty stack.
    chmodSync(config, 0o000);
    try {
      const loaded = loadProjectPathsWithSkipped(registry);
      assert.deepEqual(loaded.paths, []);
      assert.ok(loaded.failure?.includes(registry), loaded.failure);
      assert.match(loaded.failure, /not readable/);
    } finally {
      chmodSync(config, 0o700);
    }
  },
);

test(
  "a registry replace keeps the file mode of the registry it replaces",
  { skip: process.platform === "win32" },
  () => {
    const base = mkdtempSync(join(tmpdir(), "pi-takt-bridge-projects-mode-"));
    const config = join(base, "config");
    const registry = join(config, "projects.json");
    const repo = join(base, "repo");
    mkdirSync(config);
    mkdirSync(repo);
    saveProjectPaths([repo], registry);
    chmodSync(registry, 0o600);

    saveProjectPaths([repo], registry);

    // Renaming a fresh temporary file would otherwise widen a private registry
    // to the umask default and expose the registered paths to other users.
    assert.equal(statSync(registry).mode & 0o777, 0o600);
    assert.deepEqual(loadProjectPaths(registry), [repo]);
  },
);
