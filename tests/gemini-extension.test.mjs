import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("gemini-extension.json", root), "utf8"));
const mcpConfig = JSON.parse(readFileSync(new URL("mcp.json", root), "utf8"));

test("Gemini extension preserves identifiers and exposes only find_careers_pages over Streamable HTTP", () => {
  assert.deepEqual(Object.keys(manifest).sort(), ["description", "mcpServers", "name", "version"]);
  assert.equal(manifest.name, "company-hiring-signals");
  assert.match(manifest.version, /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/);
  assert.match(manifest.description, /paused/i);
  assert.doesNotMatch(manifest.description, /count open roles/i);
  assert.deepEqual(manifest.mcpServers, {
    "signalbeam-hiring": {
      type: "http",
      url: "https://hiring.signalbeam.dev/mcp",
      includeTools: ["find_careers_pages"],
    },
  });
  assert.deepEqual(mcpConfig, {
    mcpServers: {
      "signalbeam-hiring": {
        url: "https://hiring.signalbeam.dev/mcp",
      },
    },
  });
});

test("skill and OpenAI agent metadata preserve identifiers, privacy boundaries, and paused count status", () => {
  for (const entry of ["GEMINI.md", "hooks", "commands", "agents", "policies", ".env", ".gemini"]) {
    assert.ok(!existsSync(new URL(entry, root)), `Unexpected extension entry: ${entry}`);
  }

  const skillDir = existsSync(new URL("skills/company-hiring-signals/SKILL.md", root))
    ? new URL("skills/company-hiring-signals/", root)
    : new URL("../skills/company-hiring-signals/", root);
  const markdown = readFileSync(new URL("SKILL.md", skillDir), "utf8");
  const openaiYaml = readFileSync(new URL("agents/openai.yaml", skillDir), "utf8");

  assert.match(markdown, /^---\nname: company-hiring-signals\ndescription: \S[^\n]+\nlicense: MIT\n---/);
  assert.ok(!markdown.includes("TODO") && markdown.length <= 12_000);
  assert.ok(markdown.includes("https://hiring.signalbeam.dev/links.json"));
  assert.ok(markdown.includes("https://hiring.signalbeam.dev/api/links?domain=stripe.com&domain=example.org"));
  assert.ok(markdown.includes("find_careers_pages"));
  const cli = readFileSync(new URL("check-hiring.mjs", root));
  const digest = createHash("sha256").update(cli).digest("hex");
  assert.match(markdown, /https:\/\/github\.com\/danhper\/company-hiring-signals\/blob\/[0-9a-f]{40}\/check-hiring\.mjs\b/);
  assert.ok(markdown.includes(digest), "The pinned CLI must match the reviewed source");
  assert.match(markdown, /node \/[\w/.-]+\/check-hiring\.mjs --links --csv < domains\.txt/);
  assert.doesNotMatch(markdown, /\bnode\s+(?!\/)[^\n]*check-hiring\.mjs/i);
  assert.match(markdown, /explicitly approve.*exact public domains/i);
  assert.match(markdown, /query strings.*log/i);
  assert.ok(markdown.includes("hiringCountsAvailable: false"));
  assert.doesNotMatch(markdown, /list_employers|get_company_hiring|search_ats_jobs|search_hiring_signals/);

  const emails = markdown.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [];
  assert.deepEqual([...new Set(emails)], ["contact@signalbeam.dev"]);

  assert.match(openaiYaml, /display_name:\s*"Company Hiring Signals"/);
  assert.match(openaiYaml, /\$company-hiring-signals/);
  assert.doesNotMatch(openaiYaml, /which engineering roles .* is hiring for/i);
});
