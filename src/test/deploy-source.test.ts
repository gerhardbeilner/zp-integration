// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const repo = "https://github.com/gerhardbeilner/github-project-integration.git";

describe("Dauerhafte Deploy-Quelle", () => {
  for (const file of ["scripts/deploy.sh", "scripts/setup-server2.sh", "scripts/set-git-token.sh"]) {
    it(`${file} nutzt die neue Quelle, explizite Einstellungen bleiben möglich`, () => {
      const source = readFileSync(file, "utf8");
      const assignment = source.split("\n").find((line) => line.startsWith("REPO_URL="));
      expect(assignment).toBeTruthy();
      const read = `${assignment}\nprintf '%s' "$REPO_URL"`;
      expect(execFileSync("bash", ["-c", read], { env: { PATH: process.env.PATH, REPO_URL: "" } }).toString()).toBe(repo);
      expect(execFileSync("bash", ["-c", read], { env: { PATH: process.env.PATH, REPO_URL: "https://example.org/explicit.git" } }).toString()).toBe("https://example.org/explicit.git");
    });
  }
});