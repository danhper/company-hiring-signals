import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const collection = JSON.parse(
  readFileSync(new URL("signalbeam-hiring-api.postman_collection.json", import.meta.url), "utf8"),
);
const guide = readFileSync(new URL("README.md", import.meta.url), "utf8");
const toolkitReadme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");

const ALLOWED_ROUTES = new Map([
  ["/api/company", new Set(["domain", "title"])],
  ["/api/jobs", new Set(["q", "company", "newWithinDays", "provider", "remoteOnly", "remoteScope", "seniority", "minSalaryUsd", "limit"])],
  ["/api/signals", new Set(["q", "tech", "department", "minOpenJobs", "remoteOnly", "limit"])],
  ["/sdr-hiring.csv", new Set()],
  ["/api/recruitment-leads", new Set(["role", "maxDays"])],
]);

const DEPARTMENTS = new Set(["ai_ml", "engineering", "sales_gtm", "security", "data"]);
const RECRUITING_ROLES = new Set([
  "account-executive",
  "sales-development",
  "customer-success",
  "security-engineer",
  "senior-software-engineer",
]);
const RECRUITING_MAX_DAYS = new Set([37, 90]);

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
  const host = url.host.join(".");
  const path = url.path.join("/");
  const base = `${url.protocol}://${host}/${path}`;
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

test("collection matches Postman v2.1.0 structure and has a clear first call", () => {
  assert.equal(collection.info.schema, "https://schema.getpostman.com/json/collection/v2.1.0/collection.json");
  assert.match(collection.info._postman_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(collection.info.name.length > 0);
  assert.match(collection.info.description, /apify\.com\/danhper\/ats-remote-jobs-engine\/examples\//);
  assert.ok(Array.isArray(collection.item) && collection.item.length === 6);

  const first = collection.item[0];
  assert.match(first.name, /First Call/i);
  assert.equal(new URL(first.request.url.raw).pathname, "/api/company");
  assert.ok(Array.isArray(first.response) && first.response.length === 1);
  const sampleBody = JSON.parse(first.response[0].body);
  assert.equal(sampleBody.domain, "linear.app");
  assert.equal(sampleBody.status, "matched");
  assert.ok(Array.isArray(sampleBody.examples) && sampleBody.examples.length >= 1);
});

test("collection has no auth, scripts, variables, non-GET methods, or unsafe headers/domains", () => {
  const keys = collectKeys(collection);
  for (const forbidden of ["auth", "event", "script", "variable", "prerequest", "exec"]) {
    assert.ok(!keys.has(forbidden), `Forbidden key found: ${forbidden}`);
  }

  const rawText = JSON.stringify(collection);
  assert.doesNotMatch(rawText, /Bearer |apify_api_|x-api-key|authorization|[?&](?:token|key|secret|password|auth)=/i);

  for (const item of collection.item) {
    assert.equal(item.request.method, "GET");
    assert.ok(!("body" in item.request), "GET request must not include a body");
    for (const header of item.request.header) {
      assert.equal(header.key, "Accept");
      assert.ok(header.value === "application/json" || header.value === "text/csv");
    }
    for (const example of item.response ?? []) {
      assert.equal(example.originalRequest.method, "GET");
      assert.equal(example.originalRequest.url.raw, buildUrlFromParts(example.originalRequest.url));
    }
  }
});

test("all request URLs match documented hiring API routes and literal examples", () => {
  for (const item of collection.item) {
    const urlObj = item.request.url;
    assert.equal(urlObj.raw, buildUrlFromParts(urlObj));

    const parsed = new URL(urlObj.raw);
    assert.equal(parsed.protocol, "https:");
    assert.equal(parsed.hostname, "hiring.signalbeam.dev");
    assert.equal(parsed.username, "");
    assert.equal(parsed.password, "");

    const allowedParams = ALLOWED_ROUTES.get(parsed.pathname);
    assert.ok(allowedParams, `Unexpected route: ${parsed.pathname}`);

    for (const [key, value] of parsed.searchParams.entries()) {
      assert.ok(allowedParams.has(key), `Unexpected param ${key} on ${parsed.pathname}`);
      assert.ok(value.length > 0 && !/[{}]/.test(value), `Param ${key} must be a literal non-template value`);
      if (key === "limit") {
        const n = Number(value);
        assert.ok(Number.isInteger(n) && n >= 1 && n <= 100);
      }
      if (key === "minSalaryUsd") {
        const n = Number(value);
        assert.ok(Number.isInteger(n) && n >= 1 && n <= 2500000);
      }
      if (key === "newWithinDays") {
        const n = Number(value);
        assert.ok(Number.isInteger(n) && n >= 1 && n <= 90);
      }
      if (key === "department") {
        assert.ok(DEPARTMENTS.has(value));
      }
      if (key === "role") {
        assert.ok(RECRUITING_ROLES.has(value));
      }
      if (key === "maxDays") {
        const n = Number(value);
        assert.ok(Number.isInteger(n) && RECRUITING_MAX_DAYS.has(n));
      }
    }
  }

  const sixth = collection.item[5];
  assert.equal(sixth.request.url.raw, "https://hiring.signalbeam.dev/api/recruitment-leads?role=account-executive&maxDays=37");
  assert.deepEqual(
    sixth.request.header.map((h) => [h.key, h.value]),
    [["Accept", "application/json"]],
  );
});

test("documentation links the collection, all requests, n8n Cloud guide, and voluntary Apify examples", () => {
  assert.ok(guide.includes("signalbeam-hiring-api.postman_collection.json"));
  assert.ok(guide.includes("n8n-cloud.md"));
  assert.ok(guide.includes("https://raw.githubusercontent.com/danhper/company-hiring-signals/main/workflows/hiring-api/signalbeam-hiring-api.postman_collection.json"));
  assert.ok(guide.includes("https://hiring.signalbeam.dev/docs"));
  assert.doesNotMatch(guide, /<\s*30\s*(?:s|sec|seconds)/i);
  for (const item of collection.item) {
    assert.ok(guide.includes(item.name), `README missing request: ${item.name}`);
  }
  assert.ok(guide.includes("https://apify.com/danhper/ats-remote-jobs-engine/examples/jobs-by-company-domain"));
  assert.ok(guide.includes("https://apify.com/danhper/ats-remote-jobs-engine/examples/companies-hiring-sdrs"));
  assert.ok(toolkitReadme.includes("workflows/hiring-api/"));
  assert.ok(toolkitReadme.includes("workflows/*/*.test.mjs"));

  for (const doc of [guide, toolkitReadme]) {
    assert.ok(doc.includes("https://hiring.signalbeam.dev/recruitment-leads?source=github"));
    assert.ok(doc.includes("https://hiring.signalbeam.dev/recruitment-leads.csv?source=github"));
    assert.ok(doc.includes("/api/recruitment-leads?role=account-executive&maxDays=37"));
    assert.ok(doc.includes("maxDays=90"));
    for (const role of RECRUITING_ROLES) {
      assert.ok(doc.includes(role), `Doc missing role slug: ${role}`);
    }
    assert.doesNotMatch(doc, /\/api\/recruitment-leads[^)\s]*source=/);
  }
  assert.ok(toolkitReadme.includes("https://hiring.signalbeam.dev/api/recruitment-leads?role=account-executive&maxDays=37"));
});
