import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const guide = readFileSync(new URL("n8n-cloud.md", import.meta.url), "utf8");

test("manual n8n imports use the two documented public GETs without credentials", () => {
  const commands = [...guide.matchAll(/^`{3}sh\n([^`]+)\n`{3}/gm)].map(([, cmd]) => cmd);
  assert.deepEqual(commands, [
    "curl -H 'Accept: application/json' 'https://hiring.signalbeam.dev/api/jobs?newWithinDays=7&remoteOnly=true&limit=5'",
    "curl -H 'Accept: application/json' 'https://hiring.signalbeam.dev/api/company?domain=linear.app&title=engineer'",
  ]);
  assert.doesNotMatch(guide, /Bearer |apify_api_|x-api-key|authorization|[?&](?:token|key|secret|password|auth)=/i);
  assert.ok(guide.includes("https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest#import-curl-command"));
});

test("manual guide preserves filters in the CSV and distinguishes unknown employers", () => {
  assert.ok(guide.includes("https://hiring.signalbeam.dev/jobs.csv?newWithinDays=7&remoteOnly=true&limit=5"));
  for (const status of ["not_indexed", "unavailable"]) {
    const row = guide.split("\n").find(line => line.startsWith("| `" + status + "`"));
    assert.ok(row?.includes("`null`"));
  }
  assert.ok(guide.includes("https://apify.com/danhper/ats-remote-jobs-engine/examples/jobs-by-company-domain"));
});
