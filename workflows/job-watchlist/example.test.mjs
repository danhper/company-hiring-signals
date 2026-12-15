import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const guide = readFileSync(new URL("README.md", import.meta.url), "utf8");
const plan = JSON.parse(readFileSync(new URL("call-actor.json", import.meta.url), "utf8"));

test("the published opt-in example uses only the reviewed Actor and tight limits", () => {
  assert.equal(plan.actor, "danhper/ats-remote-jobs-engine");
  assert.deepEqual(plan.callOptions, { memory: 512, timeout: 100, maxTotalChargeUsd: 0.01 });
  assert.deepEqual(plan.input, {
    searchIndex: false, authorizedSources: false,
    companyBoards: [],
    liveCompanyDomains: ["careers.example"],
    titleKeywords: ["engineer"],
    maxJobsPerCompany: 2,
    maxJobs: 2,
  });
  assert.equal(plan.waitSecs, 35);
  assert.ok(plan.input.maxJobs * 0.002 <= plan.callOptions.maxTotalChargeUsd);
  assert.doesNotMatch(guide, /Bearer |apify_api_|[?&]token=|@perez\.sh/i);
});

test("copyable requests use the same fictional source and bounds", () => {
  const blocks = [...guide.matchAll(/```json\n([\s\S]*?)\n```/g)].map(m=>JSON.parse(m[1]));
  assert.deepEqual(blocks, [
    plan,
    {runId:"RUN_ID",recordKey:"RUN_SUMMARY"},
    {runId:"RUN_ID",limit:2,fields:"domain,id,title,url"},
    {runId:"RUN_ID",recordKey:"NEXT_INPUT"},
  ]);
  const url = new URL(guide.match(/https:\/\/mcp\.apify\.com\/[^\s)]+/)[0]);
  assert.deepEqual([...url.searchParams], [["tools", "call-actor,get-dataset-items,get-key-value-store-record,get-actor-run"]]);
});
