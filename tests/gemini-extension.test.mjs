import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("gemini-extension.json", root), "utf8"));

test("Gemini installs one public Streamable HTTP server with only the four hiring tools", () => {
  assert.deepEqual(Object.keys(manifest).sort(), ["description", "mcpServers", "name", "version"]);
  assert.equal(manifest.name, "company-hiring-signals");
  assert.match(manifest.version, /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/);
  assert.ok(manifest.description.trim());
  assert.deepEqual(manifest.mcpServers, {
    "signalbeam-hiring": {
      type: "http",
      url: "https://hiring.signalbeam.dev/mcp?source=gemini",
      includeTools: ["list_employers", "get_company_hiring", "search_ats_jobs", "search_hiring_signals"],
    },
  });
});

test("Gemini loads the existing skill without implicit hooks, commands, agents, or policies", () => {
  for (const entry of ["GEMINI.md", "hooks", "commands", "agents", "policies", ".env", ".gemini"]) {
    assert.ok(!existsSync(new URL(entry, root)), `Unexpected extension entry: ${entry}`);
  }

  const skillPath = "skills/company-hiring-signals/SKILL.md";
  const packagedSkill = new URL(skillPath, root);
  // The lab tracks the skill next to the toolkit. The public repo ships it inside the toolkit.
  const skill = existsSync(packagedSkill) ? packagedSkill : new URL(`../${skillPath}`, root);
  const markdown = readFileSync(skill, "utf8");
  assert.match(markdown, /^---\r?\nname: company-hiring-signals\r?\ndescription: \S/);
});
