import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync, spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {Readable} from "node:stream";
import {
  DIRECTORY_URL,
  MAX_DOMAINS,
  check,
  csvCell,
  parse,
  parseDirectory,
  readStdin,
  report,
} from "../check-hiring.mjs";

const directoryFixture = {
  version: "3.0.0",
  directory: "available",
  sharedIndex: "paused",
  jobCollection: false,
  hiringCountsAvailable: false,
  reviewDate: "2026-12-15",
  details: "https://hiring.signalbeam.dev/status",
  employers: [
    {
      domain: "linear.app",
      name: "Linear",
      boardUrl: "https://jobs.ashbyhq.com/linear",
      provider: "ashby",
    },
    {
      domain: "stripe.com",
      name: "Stripe",
      boardUrl: "https://job-boards.greenhouse.io/stripe",
      provider: "greenhouse",
    },
  ],
};

const mockDirectoryFetch = (payload = directoryFixture, calls = []) => async (url, init) => {
  calls.push({url: String(url), init});
  return Response.json(payload);
};

test("privacy: fetches /links.json once with zero query params and never transmits private input domains", async () => {
  const calls = [];
  const privateStdin = "# Private prospect list\nprivate-prospect-alpha.example\nWWW.STRIPE.COM, secret-client-beta.example;\nstripe.com\n";
  const result = await check(["--links", "LINEAR.APP", "--json"], {
    fetchFn: mockDirectoryFetch(directoryFixture, calls),
    stdin: privateStdin,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, DIRECTORY_URL);
  assert.equal(new URL(calls[0].url).search, "");
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(calls[0].init.body, undefined);
  assert.deepEqual(calls[0].init.headers, {accept: "application/json"});

  const serializedCall = JSON.stringify(calls);
  for (const sensitive of ["private-prospect-alpha.example", "secret-client-beta.example", "stripe.com", "linear.app"]) {
    assert.equal(serializedCall.includes(sensitive), false, `Leaked input domain in fetch call: ${sensitive}`);
  }

  const parsed = JSON.parse(result.output);
  assert.equal(parsed.hiringCountsAvailable, false);
  assert.equal(parsed.reviewDate, "2026-12-15");
  assert.deepEqual(parsed.results, [
    {
      domain: "linear.app",
      status: "matched",
      name: "Linear",
      provider: "ashby",
      boardUrl: "https://jobs.ashbyhq.com/linear",
    },
    {
      domain: "private-prospect-alpha.example",
      status: "unknown",
      name: null,
      provider: null,
      boardUrl: null,
    },
    {
      domain: "stripe.com",
      status: "matched",
      name: "Stripe",
      provider: "greenhouse",
      boardUrl: "https://job-boards.greenhouse.io/stripe",
    },
    {
      domain: "secret-client-beta.example",
      status: "unknown",
      name: null,
      provider: null,
      boardUrl: null,
    },
  ]);

  for (const row of parsed.results) {
    for (const forbidden of ["openJobs", "matchingJobs", "added7d", "matchingAdded7d", "examples"]) {
      assert.equal(forbidden in row, false, `Unexpected vacancy field: ${forbidden}`);
    }
  }
});

test("supports stdin stream reading and up to 500 domains in a single offline-matched batch", async () => {
  const text = await readStdin(Readable.from(["stripe.com\n", "# comment\nlinear.app, unknown.example\r\n"]));
  const parsed = parse(["--links", "--stdin"], text);
  assert.deepEqual(parsed.domains, ["stripe.com", "linear.app", "unknown.example"]);

  const maxBatch = Array.from({length: MAX_DOMAINS}, (_, i) => (i === 0 ? "www.stripe.com" : `company-${i}.example`));
  const calls = [];
  const res = await check(["--links", ...maxBatch], mockDirectoryFetch(directoryFixture, calls));
  assert.equal(calls.length, 1);
  assert.equal(res.results.length, MAX_DOMAINS);
  assert.equal(res.results[0].status, "matched");
  assert.equal(res.results[1].status, "unknown");
  assert.match(res.output, /Summary: 1 matched, 499 unknown \(500 unique domains, directory reviewed 2026-12-15\)\./);
  assert.match(res.output, /does not establish open roles/);
});

test("legacy job-count CLI commands and missing --links fail helpfully with exit code 2 before network", async () => {
  const neverFetch = async () => assert.fail("Must not contact the network on legacy or invalid commands");
  const legacyInvocations = [
    ["stripe.com"],
    ["linear.app", "--json"],
    ["stripe.com", "linear.app", "--title", "engineer"],
    ["stripe.com", "linear.app", "--title", "product manager", "--csv"],
    ["--links", "stripe.com", "--title", "engineer"],
    ["--links", "stripe.com", "--title=engineer"],
  ];

  for (const args of legacyInvocations) {
    await assert.rejects(
      () => check(args, neverFetch),
      err => {
        assert.equal(err.exitCode, 2);
        assert.match(err.message, /paused/i);
        assert.match(err.message, /--links/);
        return true;
      },
      `Expected legacy command to fail helpfully: ${args.join(" ")}`,
    );
  }

  const cliPath = new URL("../check-hiring.mjs", import.meta.url).pathname;
  const proc = spawnSync(process.execPath, [cliPath, "stripe.com", "--title", "engineer"], {encoding: "utf8"});
  assert.equal(proc.status, 2);
  assert.equal(proc.stdout, "");
  assert.match(proc.stderr, /paused/i);
  assert.match(proc.stderr, /--links/);
});

test("malformed domains, oversized stdin, >500 entries, and invalid flags fail before network", async () => {
  const neverFetch = async () => assert.fail("Must not contact the network on malformed input");
  const badArgsList = [
    [],
    ["--links"],
    ["--links", "https://stripe.com"],
    ["--links", "http://stripe.com"],
    ["--links", "stripe.com/jobs"],
    ["--links", "stripe.com?domain=1"],
    ["--links", "stripe.com#careers"],
    ["--links", "stripe.com:443"],
    ["--links", "talent@stripe.com"],
    ["--links", "127.0.0.1"],
    ["--links", "localhost"],
    ["--links", "bad.123"],
    ["--links", "-stripe.com"],
    ["--links", "stripe-.com"],
    ["--links", `${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(60)}.${"e".repeat(20)}.com`],
    ["--links", "stripe.com", "--json", "--csv"],
    ["--links", "--unknown-flag", "stripe.com"],
    ["--links", ...Array.from({length: MAX_DOMAINS + 1}, (_, i) => `d${i}.example`)],
  ];

  for (const args of badArgsList) {
    await assert.rejects(
      () => check(args, neverFetch),
      err => err.exitCode === 2,
      `Expected input failure for: ${args.join(" ")}`,
    );
  }

  const over500Stdin = Array.from({length: MAX_DOMAINS + 1}, (_, i) => `row-${i}.example`).join("\n");
  assert.throws(() => parse(["--links"], over500Stdin), err => err.exitCode === 2);

  const hugeStdin = "a.example\n".repeat(30_000);
  assert.throws(() => parse(["--links"], hugeStdin), err => err.exitCode === 2);
  await assert.rejects(() => readStdin(Readable.from([Buffer.alloc(270_000, "a")])), err => err.exitCode === 2);
});

test("network failures, HTTP 503 index_paused, and malformed directory payloads fail closed with exit code 1", async () => {
  const brokenFetchers = [
    async () => {
      throw new TypeError("fetch failed");
    },
    async () => {
      const e = new Error("Timed out");
      e.name = "TimeoutError";
      throw e;
    },
    async () => Response.json({code: "index_paused", hiringCountsAvailable: false}, {status: 503}),
    async () => new Response("Internal error", {status: 500}),
    async () => new Response("", {status: 404}),
    async () => new Response("not-json", {status: 200, headers: {"content-type": "application/json"}}),
    mockDirectoryFetch(null),
    mockDirectoryFetch([]),
    mockDirectoryFetch({...directoryFixture, directory: "paused"}),
    mockDirectoryFetch({...directoryFixture, hiringCountsAvailable: true}),
    mockDirectoryFetch({...directoryFixture, reviewDate: "15-12-2026"}),
    mockDirectoryFetch({...directoryFixture, employers: "invalid"}),
    mockDirectoryFetch({
      ...directoryFixture,
      employers: [...directoryFixture.employers, directoryFixture.employers[0]],
    }),
    mockDirectoryFetch({
      ...directoryFixture,
      employers: [{domain: "www.stripe.com", name: "Stripe", provider: "greenhouse", boardUrl: "https://stripe.com/jobs"}],
    }),
    mockDirectoryFetch({
      ...directoryFixture,
      employers: [{domain: "stripe.com", name: "Stripe", provider: "greenhouse", boardUrl: "http://job-boards.greenhouse.io/stripe"}],
    }),
    mockDirectoryFetch({
      ...directoryFixture,
      employers: [{domain: "stripe.com", name: "Stripe", provider: "greenhouse", boardUrl: "javascript:alert(1)"}],
    }),
    mockDirectoryFetch({
      ...directoryFixture,
      employers: [{domain: "stripe.com", name: "Stripe", provider: "greenhouse", boardUrl: "https://user:secret@jobs.ashbyhq.com/linear"}],
    }),
    mockDirectoryFetch({
      ...directoryFixture,
      employers: [{domain: "stripe.com", name: "   ", provider: "greenhouse", boardUrl: "https://job-boards.greenhouse.io/stripe"}],
    }),
    mockDirectoryFetch({
      ...directoryFixture,
      employers: [{domain: "stripe.com", name: "Stripe", provider: "bad provider!", boardUrl: "https://job-boards.greenhouse.io/stripe"}],
    }),
  ];

  for (const fetchFn of brokenFetchers) {
    await assert.rejects(
      () => check(["--links", "stripe.com", "--json"], fetchFn),
      err => err.exitCode === 1,
    );
  }

  assert.throws(() => parseDirectory({...directoryFixture, hiringCountsAvailable: true}), err => err.exitCode === 1);
  assert.throws(() => report([{domain: "stripe.com", status: "hiring"}], "text"), err => err.exitCode === 1);
});

test("CSV output is formula-safe, unknown cells stay empty, and terminal controls are stripped", async () => {
  for (const formula of ['=SUM("a,b")', " +cmd|' /C calc'!A0", "-2+3", "@IMPORTXML(A1,B1)", "\t=1+1", "\r=1+1", "\n=1+1", "＝1+1", "＋1", "－1", "＠x"]) {
    const encoded = csvCell(formula);
    assert.ok(encoded.startsWith('"\''), `Expected leading apostrophe protection for ${JSON.stringify(formula)}, got ${encoded}`);
  }

  const hostileDirectory = {
    ...directoryFixture,
    employers: [
      {
        domain: "formula.example",
        name: '=HYPERLINK("https://evil.example","Click, ""now""")',
        provider: "greenhouse",
        boardUrl: "https://job-boards.greenhouse.io/formula",
      },
      {
        domain: "ansi.example",
        name: "\x1b[31mRed\u202eCorp\nInc",
        provider: "ashby",
        boardUrl: "https://jobs.ashbyhq.com/ansicorp",
      },
    ],
  };

  const csvRun = await check(["--links", "formula.example", "unknown.example", "--csv"], mockDirectoryFetch(hostileDirectory));
  const lines = csvRun.output.split("\r\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0], "domain,status,name,provider,boardUrl,reviewDate");
  assert.ok(lines[1].includes('"\'=HYPERLINK(""https://evil.example"",""Click, """"now"""""")"'));
  assert.equal(lines[2], '"unknown.example","unknown",,,,"2026-12-15"');
  assert.doesNotMatch(csvRun.output, /"0"|"null"/);

  const textRun = await check(["--links", "ansi.example"], mockDirectoryFetch(hostileDirectory));
  assert.doesNotMatch(textRun.output, /\x1b|\u202e/);
  assert.match(textRun.output, /Red Corp Inc \(ashby\)/);
});

test("CLI --help usage, README SHA-256 digest, and contact rules match check-hiring.mjs", () => {
  const root = new URL("../", import.meta.url);
  const cliPath = new URL("check-hiring.mjs", root);
  const cliSource = readFileSync(cliPath, "utf8");
  const help = execFileSync(process.execPath, [cliPath.pathname, "--help"], {encoding: "utf8"});
  assert.match(help, /^Usage: node check-hiring\.mjs --links /);
  assert.ok(help.includes(DIRECTORY_URL));

  assert.doesNotMatch(cliSource, /\/api\/company|\/api\/jobs|\/api\/signals/);

  const sha256 = createHash("sha256").update(readFileSync(cliPath)).digest("hex");
  const readme = readFileSync(new URL("README.md", root), "utf8");
  const section = readme.split("## Match domains locally from the terminal")[1]?.split("\n## ")[0] ?? "";
  assert.ok(section, "README.md must include the Match domains locally from the terminal section");
  const digests = section.match(/\b[0-9a-f]{64}\b/g) ?? [];
  assert.ok(digests.length >= 3, "README.md install instructions must document the SHA-256 literal");
  for (const digest of digests) {
    assert.equal(digest, sha256, "README.md documented digest must match check-hiring.mjs");
  }
  assert.ok(section.includes("shasum -a 256 -c -"), "README.md must use fail-closed shasum -a 256 -c -");
  assert.ok(section.includes("test ! -e check-hiring.mjs"), "README.md must avoid overwriting existing check-hiring.mjs");

  const emails = readme.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [];
  assert.deepEqual([...new Set(emails)], ["contact@signalbeam.dev"]);
});
