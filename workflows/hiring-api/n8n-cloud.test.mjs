import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const guide = readFileSync(new URL("n8n-cloud.md", import.meta.url), "utf8");

test("manual n8n imports use only live read-only GET endpoints without credentials or extra params", () => {
  const commands = [...guide.matchAll(/^`{3}sh\n([^`]+)\n`{3}/gm)].map(([, cmd]) => cmd.trim());
  assert.deepEqual(commands, [
    "curl -H 'Accept: application/json' 'https://hiring.signalbeam.dev/links.json'",
    "curl -H 'Accept: application/json' 'https://hiring.signalbeam.dev/api/links?domain=stripe.com&domain=example.org'",
  ]);

  const staticUrl = new URL(commands[0].match(/'(https:\/\/[^']+)'/)[1]);
  assert.equal(staticUrl.pathname, "/links.json");
  assert.equal(staticUrl.search, "", "Privacy-preserving directory download must send zero query parameters");

  const directUrl = new URL(commands[1].match(/'(https:\/\/[^']+)'/)[1]);
  assert.equal(directUrl.pathname, "/api/links");
  assert.deepEqual([...new Set(directUrl.searchParams.keys())], ["domain"]);
  const domains = directUrl.searchParams.getAll("domain");
  assert.ok(domains.length >= 1 && domains.length <= 20);

  assert.doesNotMatch(guide, /Bearer |apify_api_|x-api-key|authorization|[?&](?:token|key|secret|password|auth|source|title)=/i);
  assert.ok(guide.includes("https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest#import-curl-command"));
});

test("n8n guide documents local privacy matching, null unknown fields, and HTTP 503 index_paused handling", () => {
  assert.ok(guide.includes("500"));
  assert.ok(guide.includes("`hiringCountsAvailable` (`false`)"));
  assert.ok(guide.includes("`index_paused`"));
  assert.ok(guide.includes("check-hiring.mjs --links"));

  const unknownRow = guide.split("\n").find((line) => line.startsWith("| `unknown`"));
  assert.ok(unknownRow?.includes("`null`"));

  const pausedRow = guide.split("\n").find((line) => line.startsWith("| `503`"));
  assert.ok(pausedRow?.includes("zero openings"));

  const emails = guide.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [];
  assert.deepEqual([...new Set(emails)], ["contact@signalbeam.dev"]);
});
