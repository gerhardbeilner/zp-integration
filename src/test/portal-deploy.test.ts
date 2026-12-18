// @vitest-environment node
import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

type DeployOptions = {
  /** Backend-Zugang eingerichtet (ssh/docker werden lokal nachgestellt). */
  backend?: boolean;
  /** Dateien in supabase/manual-migrations des neuen Stands. */
  migrations?: string[];
  /** Bereits als eingespielt vermerkte Änderungen auf dem Portal-Server. */
  applied?: string[];
  /** Funktionsstand, den das Backend schon hat ("same" = identisch zum neuen Stand). */
  functionsCurrent?: boolean;
};

function runDeploy(failure = "", options: DeployOptions = {}) {
  const root = mkdtempSync(join(tmpdir(), "portal-deploy-test-"));
  const project = join(root, "portal");
  const bin = join(root, "bin");
  mkdirSync(bin);
  mkdirSync(join(project, ".releases", "old", ".output"), { recursive: true });
  symlinkSync(join(project, ".releases", "old"), join(project, ".current"));
  const baseSettings = 'VITE_SUPABASE_URL=https://api.portalmitarbeiter.com\nVITE_SUPABASE_PUBLISHABLE_KEY=public-test-key\n';
  const backendDir = join(root, "backend");
  mkdirSync(join(backendDir, "volumes", "functions", "only-on-server"), { recursive: true });
  const settings = baseSettings + (options.backend ? "BACKEND_SSH=root@backend.test\n" : "");
  writeFileSync(join(project, ".env"), settings);
  writeFileSync(join(project, ".env.server"), settings);
  mkdirSync(join(project, "supabase", "manual-migrations"), { recursive: true });
  mkdirSync(join(project, "src", "landing-themes", "site-1"), { recursive: true });
  writeFileSync(join(project, "src", "landing-themes", "site-1", "template.html"), "<p>neu</p>\n");
  mkdirSync(join(project, "supabase", "functions", "main"), { recursive: true });
  writeFileSync(join(project, "supabase", "functions", "main", "index.ts"), "// neu\n");
  for (const name of options.migrations ?? []) {
    writeFileSync(join(project, "supabase", "manual-migrations", name), `-- ${name}\n`);
  }
  if (options.applied) writeFileSync(join(project, ".deploy-migrations-applied"), options.applied.map((n) => `${n}\n`).join(""));
  if (options.functionsCurrent) {
    const hash = spawnSync("bash", ["-c", "find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1"], {
      cwd: join(project, "supabase", "functions"), encoding: "utf8",
    }).stdout.trim();
    writeFileSync(join(backendDir, ".portal-functions-version"), `${hash}\n`);
  }
  const mock = `#!/bin/bash
cmd="$(basename "$0")"
printf '%s %s\\n' "$cmd" "$*" >> "$TEST_LOG"
case "$cmd" in
  ssh)
    # Stellt den Backend-Server lokal nach: Optionen und Ziel überspringen, Rest ausführen.
    while [ "$1" = -o ]; do shift 2; done
    shift
    if [ "$1" = bash ]; then exec "$@"; else exec bash -c "$*"; fi
    ;;
  docker)
    if [ "$1" = exec ] && [ "$2" = -i ]; then
      sql="$(cat)"
      case "$*" in *single-transaction*)
        printf 'APPLY %s\\n' "$sql" >> "$TEST_LOG"
        [ "$FAILURE" != migration ] || exit 1 ;;
      esac
    fi
    ;;
  git)
    if [ "$1" = show ] && [ "$FAILURE" = selfupdate ]; then
      printf '#!/bin/bash\\necho SELF_UPDATED_RAN\\n'
    fi
    if [ "$1" = reset ]; then
      printf 'overwritten\\n' > "$PROJECT_DIR/.env"
      printf 'overwritten\\n' > "$PROJECT_DIR/.env.server"
      [ "$FAILURE" != git ] || exit 1
    fi
    ;;
  npm)
    if [ "$1" = run ]; then
      [ "$FAILURE" != build ] || exit 1
      mkdir -p "$PROJECT_DIR/.output/server" "$PROJECT_DIR/.output/public"
      touch "$PROJECT_DIR/.output/server/index.mjs"
    fi
    ;;
  systemctl)
    if [ "$1" = restart ] && [ "$FAILURE" = restart ] && [ ! -f "$RESTART_MARKER" ]; then
      touch "$RESTART_MARKER"; exit 1
    fi
    ;;
  curl) if [ "$FAILURE" = health ]; then printf 500; else printf 200; fi ;;
  crontab) printf 'lead-mailing-cron\\nauto-assign-cron\\n' ;;
esac
`;
  for (const name of ["git", "npm", "systemctl", "curl", "sleep", "journalctl", "crontab", "bun", "ssh", "psql", "docker"]) {
    writeFileSync(join(bin, name), mock, { mode: 0o755 });
  }
  const log = join(root, "commands.log");
  const result = spawnSync("bash", [resolve("scripts/deploy.sh")], {
    env: { ...process.env, PATH: `${bin}:${process.env["PATH"]}`, PROJECT_DIR: project,
      FAILURE: failure, TEST_LOG: log, RESTART_MARKER: join(root, "restart-failed"),
      REPO_URL: "https://example.org/test.git", PORT: "3000", BACKEND_SUPABASE_DIR: backendDir },
    encoding: "utf8", timeout: 10000,
  });
  const output = {
    status: result.status, stdout: result.stdout,
    env: readFileSync(join(project, ".env"), "utf8"),
    serverEnv: readFileSync(join(project, ".env.server"), "utf8"),
    active: realpathSync(join(project, ".current")),
    old: join(project, ".releases", "old"),
    log: readFileSync(log, "utf8"), settings, stderr: result.stderr,
    localState: existsSync(join(project, ".deploy-migrations-applied")) ? readFileSync(join(project, ".deploy-migrations-applied"), "utf8") : "",
    backendState: existsSync(join(backendDir, ".migrations-applied")) ? readFileSync(join(backendDir, ".migrations-applied"), "utf8") : "",
    backendFunction: existsSync(join(backendDir, "volumes", "functions", "main", "index.ts")),
    serverOnlyFunctionKept: existsSync(join(backendDir, "volumes", "functions", "only-on-server")),
  };
  rmSync(root, { recursive: true, force: true });
  return output;
}

describe("Einfacher Portal-Deploy", () => {
  it("nutzt npm, erhält beide Einstellungen und aktiviert .current ohne fremde Server", () => {
    const result = runDeploy();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("NEUE VERSION AKTIV");
    expect(result.active).not.toBe(result.old);
    expect(result.env).toBe(result.settings);
    expect(result.serverEnv).toBe(result.settings);
    expect(result.log).toContain("npm install --no-package-lock --include=dev");
    expect(result.log).toContain("npm run build");
    expect(result.log).not.toMatch(/^(bun|ssh|psql|docker) /m);
  });
  it("startet mit dem neuesten Deploy-Skript neu, wenn es sich geändert hat", () => {
    const result = runDeploy("selfupdate");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("SELF_UPDATED_RAN");
    expect(result.active).toBe(result.old);
  });
  it("spielt nur fehlende Datenbank-Änderungen und geänderte Funktionen vor dem Umschalten ein", () => {
    const result = runDeploy("", { backend: true, migrations: ["001_alt.sql", "002_neu.sql"], applied: ["001_alt.sql"] });
    expect(result.status).toBe(0);
    expect(result.log).not.toContain("APPLY -- 001_alt.sql");
    expect(result.log.match(/APPLY -- 002_neu\.sql/g)).toHaveLength(1);
    expect(result.log).toContain("pg_dump");
    expect(result.log.indexOf("APPLY -- 002_neu.sql")).toBeLessThan(result.log.indexOf("systemctl restart"));
    expect(result.backendState).toBe("002_neu.sql\n");
    expect(result.localState).toBe("001_alt.sql\n002_neu.sql\n");
    expect(result.backendFunction).toBe(true);
    expect(result.serverOnlyFunctionKept).toBe(true);
    expect(result.log).toContain("docker restart supabase-edge-functions");
    expect(result.env).toBe(result.settings);
    expect(result.log.indexOf("themes_resync_requested_at")).toBeGreaterThan(result.log.indexOf("systemctl restart"));
  });
  it("meldet geänderte Websites ohne Backend-Zugang nicht und bricht dabei nicht ab", () => {
    const result = runDeploy();
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Websites geändert");
  });
  it("lässt ein aktuelles Backend unberührt", () => {
    const result = runDeploy("", { backend: true, migrations: ["001_alt.sql"], applied: ["001_alt.sql"], functionsCurrent: true });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Backend ist aktuell");
    expect(result.log).not.toContain("APPLY");
    expect(result.log).not.toContain("docker restart");
  });
  it("bricht vor dem Umschalten ab, wenn eine Datenbank-Änderung fehlschlägt", () => {
    const result = runDeploy("migration", { backend: true, migrations: ["001_alt.sql", "002_neu.sql"], applied: ["001_alt.sql"] });
    expect(result.status).not.toBe(0);
    expect(result.active).toBe(result.old);
    expect(result.backendState).not.toContain("002_neu.sql");
    expect(result.localState).toBe("001_alt.sql\n");
    expect(result.log).not.toContain("systemctl restart");
    expect(result.log).not.toContain("npm run build");
  });
  it("spielt bei unbekanntem Datenbankstand nichts automatisch ein", () => {
    const result = runDeploy("", { backend: true, migrations: ["001_alt.sql"] });
    expect(result.status).not.toBe(0);
    expect(result.active).toBe(result.old);
    expect(result.log).not.toMatch(/^docker /m);
  });
  it("stoppt bei wartenden Datenbank-Änderungen ohne eingerichteten Backend-Zugang", () => {
    const result = runDeploy("", { migrations: ["001_alt.sql", "002_neu.sql"], applied: ["001_alt.sql"] });
    expect(result.status).not.toBe(0);
    expect(result.active).toBe(result.old);
    expect(result.stderr).toContain("setup-backend-access.sh");
    expect(result.log).not.toMatch(/^(ssh|docker) /m);
  });
  for (const failure of ["git", "build", "restart", "health"]) {
    it(`behält den alten aktiven Stand und Einstellungen bei ${failure}-Fehler`, () => {
      const result = runDeploy(failure);
      expect(result.status).not.toBe(0);
      expect(result.active).toBe(result.old);
      expect(result.env).toBe(result.settings);
      expect(result.serverEnv).toBe(result.settings);
      expect(result.stdout).not.toContain("NEUE VERSION AKTIV");
      if (failure === "git" || failure === "build") expect(result.log).not.toContain("systemctl restart");
      else expect(result.log.match(/systemctl restart/g)).toHaveLength(2);
    });
  }
});
