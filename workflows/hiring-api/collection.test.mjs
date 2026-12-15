import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const collection = JSON.parse(
  readFileSync(new URL("signalbeam-hiring-api.postman_collection.json", import.meta.url), "utf8"),
);
const guide = readFileSync(new URL("README.md", import.meta.url), "utf8");
const sdrGuide = readFileSync(new URL("../sdr-hiring/README.md", import.meta.url), "utf8");
const toolkitReadme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");

const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const ALLOWED_ROUTES = new Map([
  ["/api/links", new Set(["domain"])],
  ["/links.json", new Set()],
  ["/api/health", new Set()],
  ["/openapi.json", new Set()],
]);
const PAUSED_ROUTES = [
  "/api/company",
  "/api/jobs",
  "/api/signals",
  "/api/coverage",
  "/api/recruitment-leads",
  "/sdr-hiring.csv",
  "/jobs.csv",
  "/recruitment-leads.csv",
];

function collectKeys(value, out = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, out);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      out.add(key);
      collectKeys(child, out);
    }
  }
  return out;
}

function buildUrlFromParts(url) {
  assert.equal(url.protocol, "https");
  assert.ok(Array.isArray(url.host) && url.host.length > 0);
  assert.ok(Array.isArray(url.path) && url.path.length > 0);
  for (const part of [...url.host, ...url.path]) {
    assert.equal(typeof part, "string");
    assert.ok(part.length > 0 && !/[{}]/.test(part), `Unexpected template or empty URL part: ${part}`);
  }
  const base = `${url.protocol}://${url.host.join(".")}/${url.path.join("/")}`;
  if (!url.query || url.query.length === 0) return base;
  assert.ok(Array.isArray(url.query));
  const qs = url.query.map((q) => {
    assert.equal(typeof q.key, "string");
    assert.equal(typeof q.value, "string");
    assert.notEqual(q.disabled, true);
    assert.ok(!/[{}]/.test(q.key) && !/[{}]/.test(q.value), `Template syntax in query: ${q.key}=${q.value}`);
    return `${q.key}=${q.value}`;
  }).join("&");
  return `${base}?${qs}`;
}

function validatePublicDirectoryRequest(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "https:" || parsed.hostname !== "hiring.signalbeam.dev" || parsed.username || parsed.password) {
    return false;
  }
  const allowedParams = ALLOWED_ROUTES.get(parsed.pathname);
  if (!allowedParams) return false;
  const keys = [...parsed.searchParams.keys()];
  if (keys.some((k) => !allowedParams.has(k))) return false;
  if (parsed.pathname === "/api/links") {
    const domains = parsed.searchParams.getAll("domain");
    if (domains.length < 1 || domains.length > 20) return false;
    for (const raw of domains) {
      const clean = raw.trim().toLowerCase().replace(/^www\./, "");
      if (!raw || raw.length > 253 || !DOMAIN_PATTERN.test(clean)) return false;
    }
  } else if (keys.length > 0) {
    return false;
  }
  return true;
}

test("collection matches Postman v2.1.0 structure and uses /api/links as its first call", () => {
  assert.equal(collection.info.schema, "https://schema.getpostman.com/json/collection/v2.1.0/collection.json");
  assert.match(collection.info._postman_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(collection.info.name.length > 0);
  assert.match(collection.info.description, /hiringCountsAvailable: false/);
  assert.match(collection.info.description, /\/links\.json/);
  assert.equal(collection.item.length, 4);

  const first = collection.item[0];
  assert.match(first.name, /First Call/i);
  assert.equal(new URL(first.request.url.raw).pathname, "/api/links");
  assert.equal(first.response.length, 1);

  const requestedDomains = new URL(first.request.url.raw).searchParams.getAll("domain");
  const sampleBody = JSON.parse(first.response[0].body);
  assert.equal(sampleBody.hiringCountsAvailable, false);
  assert.match(sampleBody.reviewDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(sampleBody.results.map((r) => r.domain), requestedDomains);

  const matched = sampleBody.results.filter((r) => r.status === "matched");
  const unknown = sampleBody.results.filter((r) => r.status === "unknown");
  assert.ok(matched.length >= 1 && unknown.length >= 1);
  for (const row of matched) {
    assert.equal(new URL(row.boardUrl).protocol, "https:");
    assert.ok(row.name && row.provider);
    assert.equal("openJobs" in row, false);
    assert.equal("matchingJobs" in row, false);
  }
  for (const row of unknown) {
    assert.equal(row.name, null);
    assert.equal(row.boardUrl, null);
    assert.equal(row.provider, null);
  }
});

test("collection has no auth, scripts, variables, non-GET methods, credentials, or paused endpoints", () => {
  const keys = collectKeys(collection);
  for (const forbidden of ["auth", "event", "script", "variable", "prerequest", "exec"]) {
    assert.ok(!keys.has(forbidden), `Forbidden key found: ${forbidden}`);
  }

  const rawText = JSON.stringify(collection);
  assert.doesNotMatch(rawText, /Bearer |apify_api_|x-api-key|authorization|[?&](?:token|key|secret|password|auth)=/i);
  for (const paused of PAUSED_ROUTES) {
    assert.equal(rawText.includes(paused), false, `Collection must not call paused route: ${paused}`);
  }

  for (const item of collection.item) {
    assert.equal(item.request.method, "GET");
    assert.equal("body" in item.request, false);
    assert.deepEqual(
      item.request.header.map((h) => [h.key, h.value]),
      [["Accept", "application/json"]],
    );
    assert.equal(item.request.url.raw, buildUrlFromParts(item.request.url));
    assert.equal(validatePublicDirectoryRequest(item.request.url.raw), true, `Invalid collection URL: ${item.request.url.raw}`);

    for (const example of item.response ?? []) {
      assert.equal(example.originalRequest.method, "GET");
      assert.equal(example.originalRequest.url.raw, buildUrlFromParts(example.originalRequest.url));
      assert.equal(validatePublicDirectoryRequest(example.originalRequest.url.raw), true);
    }
  }
});

test("route validator rejects malformed, oversized, non-HTTPS, extra-param, and paused requests", () => {
  const twentyOne = Array.from({length: 21}, (_, i) => `domain=d${i}.com`).join("&");
  const rejectedUrls = [
    "http://hiring.signalbeam.dev/api/links?domain=stripe.com",
    "https://evil.example/api/links?domain=stripe.com",
    "https://user:pass@hiring.signalbeam.dev/api/links?domain=stripe.com",
    "https://hiring.signalbeam.dev/api/links",
    "https://hiring.signalbeam.dev/api/links?domain=stripe.com&source=github",
    "https://hiring.signalbeam.dev/api/links?domain=stripe.com&title=engineer",
    "https://hiring.signalbeam.dev/api/links?domain=https://stripe.com/jobs",
    "https://hiring.signalbeam.dev/api/links?domain=jobs@stripe.com",
    `https://hiring.signalbeam.dev/api/links?${twentyOne}`,
    "https://hiring.signalbeam.dev/links.json?domain=stripe.com",
    "https://hiring.signalbeam.dev/api/company?domain=linear.app",
    "https://hiring.signalbeam.dev/api/jobs?q=engineer",
    "https://hiring.signalbeam.dev/sdr-hiring.csv",
  ];
  for (const bad of rejectedUrls) {
    assert.equal(validatePublicDirectoryRequest(bad), false, `Expected URL to be rejected: ${bad}`);
  }
});

test("workflow and toolkit guides document all live requests, privacy rules, and paused index compatibility", () => {
  assert.ok(guide.includes("signalbeam-hiring-api.postman_collection.json"));
  assert.ok(guide.includes("n8n-cloud.md"));
  assert.ok(guide.includes("https://raw.githubusercontent.com/danhper/company-hiring-signals/main/workflows/hiring-api/signalbeam-hiring-api.postman_collection.json"));
  for (const item of collection.item) {
    assert.ok(guide.includes(item.name), `workflows/hiring-api/README.md missing request: ${item.name}`);
  }
  assert.ok(guide.includes("index_paused"));
  assert.ok(sdrGuide.includes("index_paused"));
  assert.ok(sdrGuide.includes("signalbeam-sdr-hiring-lookup.xlsx"));
  assert.ok(sdrGuide.includes("check-hiring.mjs --links"));

  assert.ok(toolkitReadme.includes("workflows/hiring-api/"));
  assert.ok(toolkitReadme.includes("workflows/company-research/"));
  assert.ok(toolkitReadme.includes("skills/company-hiring-signals/SKILL.md"));
  assert.ok(toolkitReadme.includes("workflows/sdr-hiring/README.md"));

  for (const doc of [guide, sdrGuide, toolkitReadme]) {
    const emails = doc.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [];
    assert.deepEqual([...new Set(emails)], ["contact@signalbeam.dev"]);
  }
});
