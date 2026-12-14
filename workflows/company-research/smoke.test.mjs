import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// Run the JavaScript embedded in this local template, not a separate copy.
// This small harness emulates the n8n item API and the full HTTP response.
// It makes no requests and does not read a token or load n8n.
const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const workflow = read('company-research.n8n.json');
const samples = read('sample-profiles.json');
const node = name => workflow.nodes.find(n => n.name === name);
const http = node('Research companies').parameters;
const input = JSON.parse(node('Company input').parameters.jsonOutput);
const batch = { domains: samples.map(r => r.domain), hiringTitleKeywords: ['engineer'] };
const evaluate = (program, context) => structuredClone(runInNewContext(program, context, {
  timeout: 800, contextCodeGeneration: { strings: false, wasm: false },
}));

function code(name, rows, plan) {
  const source = node(name).parameters.jsCode;
  return evaluate('(function(){\n' + source + '\n})()', {
    $input: { all: () => rows.map(json => ({ json })) },
    $: label => {
      assert.equal(label, 'Preview cost');
      return { first: () => ({ json: plan }) };
    },
  });
}

function prepare(data) {
  const items = code('Preview cost', [data]);
  assert.equal(items.length, 1);
  const plan = items[0].json;
  const expression = value => {
    const match = /^=\{\{(.*)\}\}$/.exec(value);
    return match ? evaluate(match[1], { $json: plan }) : value;
  };
  const query = Object.fromEntries(http.queryParameters.parameters.map(p => [p.name, expression(p.value)]));
  return { plan, query, body: JSON.parse(expression(http.jsonBody)) };
}

function report(data, body, statusCode = 201) {
  const { plan } = prepare(data);
  const results = code('Review company evidence', [{ body, statusCode, headers: { 'test-header': 'excluded' } }], plan);
  assert.equal(results.length, plan.uniqueCompanies);
  for (const item of results) {
    assert.deepEqual(item.pairedItem, { item: 0 });
    assert.equal(typeof item.json.nextStep, 'string');
    assert.ok(Object.values(item.json).every(v => v === null || ['string', 'number'].includes(typeof v)));
  }
  return results.map(item => item.json);
}

test('manual, inactive, one fixed paid endpoint, Header Auth only, no credential data or message nodes', () => {
  assert.equal(workflow.active, false);
  assert.deepEqual(workflow.pinData, {});
  assert.equal(workflow.settings.saveManualExecutions, false);
  const nodes = workflow.nodes.filter(n => n.type !== 'n8n-nodes-base.stickyNote');
  assert.deepEqual(nodes.map(n => n.type), ['manualTrigger', 'set', 'code', 'httpRequest', 'code']
    .map(type => 'n8n-nodes-base.' + type));
  assert.equal(new Set(workflow.nodes.map(n => n.id)).size, workflow.nodes.length);
  const expected = Object.fromEntries(nodes.slice(1).map((next, i) => [
    nodes[i].name, { main: [[{ node: next.name, type: 'main', index: 0 }]] },
  ]));
  assert.deepEqual(workflow.connections, expected);
  assert.equal(node('Company input').parameters.mode, 'raw');
  for (const n of nodes.filter(n => n.type.endsWith('.code'))) {
    assert.equal(n.parameters.mode, 'runOnceForAllItems');
  }
  assert.ok(workflow.nodes.every(n => !n.credentials && !n.webhookId));
  assert.doesNotMatch(JSON.stringify(workflow), /apify_api_|[?&]token=|\$env\b|process\.env|http:\/\/localhost/i);
  assert.doesNotMatch(JSON.stringify(samples), /@|mailto:|tel:|\/in\//i);
  assert.equal(http.method, 'POST');
  assert.equal(http.url, 'https://api.apify.com/v2/actors/danhper~domain-lead-intelligence/run-sync-get-dataset-items');
  assert.equal(http.authentication, 'genericCredentialType');
  assert.equal(http.genericAuthType, 'httpHeaderAuth');
  assert.ok(!http.sendHeaders && !http.headerParameters);
  assert.ok(http.sendQuery && http.sendBody && http.specifyBody === 'json');
  assert.equal(node('Research companies').retryOnFail, false);
  assert.equal(http.options.redirect.redirect.followRedirects, false);
  assert.deepEqual(http.options.response.response, { fullResponse: true, neverError: true, responseFormat: 'json' });
  assert.ok(http.options.timeout > 180000);
});

test('one Stripe URL previews $0.003, uses a $0.01 cap and renders 166 dated title matches', () => {
  const { plan, query, body } = prepare(input);
  assert.equal(plan.estimatedMaxUsd, '0.003');
  assert.deepEqual(query, { view: 'companyResearch', format: 'json', timeout: '180', maxTotalChargeUsd: '0.01' });
  assert.deepEqual(body, { companyUrl: 'https://stripe.com', hiringTitleKeywords: ['engineer'], requireHiringEvidence: true });
  const [r] = report(input, [samples[0]]);
  assert.deepEqual([r.domain, r.review, r.matchingJobs, r.openJobs, r.matchingAdded7d],
    ['stripe.com', 'matches', 166, 731, 0]);
  assert.equal(r.jobUrl1, samples[0].jobUrl1);
  assert.equal(r.jobFirstSeenAt1, samples[0].jobFirstSeenAt1);
  assert.equal(r.hiringCheckedAt, samples[0].hiringCheckedAt);
});

test('one batch, deduplicated hostnames and current counts from both indexed and newly linked boards', () => {
  const data = {
    domains: ['https://www.LINEAR.app/pricing', 'stripe.com', 'linear.app', 'apify.com'],
    hiringTitleKeywords: [' Engineer ', 'engineer'],
  };
  const { body, plan, query } = prepare(data);
  assert.deepEqual(body, { domains: ['linear.app', 'stripe.com', 'apify.com'], companyResearch: true, hiringTitleKeywords: ['engineer'], requireHiringEvidence: true });
  assert.equal(plan.estimatedMaxUsd, '0.009');
  assert.equal(query.maxTotalChargeUsd, '0.01');
  const result = report(data, [...samples].reverse());
  assert.deepEqual(result.map(r => r.domain), body.domains);
  assert.deepEqual(result.map(r => r.matchingJobs), [7, 166, 9]);
  assert.deepEqual(result.map(r => r.review), ['matches', 'matches', 'matches']);
  assert.equal(result[2].openJobs, 14);
  assert.equal(result[2].jobTitle1, samples[2].jobTitle1);
  assert.equal(result[2].hiringVerification, 'employer_link');
  assert.equal(result[2].hiringLinkSourceUrl, 'https://apify.com/jobs');
  assert.equal(result[2].hiringProviders, 'ashby');
  assert.equal(result[2].matchingAdded7d, null);
  assert.equal(result[2].jobFirstSeenAt1, null);
  assert.match(plan.billingRule, /checked board/);
  assert.equal(result[2].sourceUrl, 'https://apify.com/');
});

test('hard limit of ten sites and a cap from $0.01 to $0.03 for every permitted size', () => {
  const domains = Array.from({ length: 11 }, (_, i) => 'team' + i + '.example.com');
  for (let n = 1; n <= 10; n++) {
    const { plan, query } = prepare({ domains: domains.slice(0, n) });
    assert.equal(plan.estimatedMaxUsd, (n * 0.003).toFixed(3));
    assert.equal(query.maxTotalChargeUsd, n <= 3 ? '0.01' : n <= 6 ? '0.02' : '0.03');
  }
  for (const invalid of [
    {}, { domains }, { domains: [] }, { ...input, domains: batch.domains },
    { companyUrl: 'https://site.example.com/?key=value' }, { companyUrl: 'localhost' },
    { companyUrl: 'http://127.0.0.1' }, { companyUrl: 'https://host.local' },
    { companyUrl: 'https://user' + '@' + 'site.example.com' }, { companyUrl: 'javascript:void(0)' },
    { ...input, requireHiringEvidence: 0 }, { ...input, requireHiringEvidence: 'false' },
    { ...input, includeContacts: true }, { ...input, maxTotalChargeUsd: 10 },
    { ...input, hiringTitleKeywords: [''] }, { ...input, hiringTitleKeywords: Array(26).fill('word') },
  ]) assert.throws(() => prepare(invalid));
  assert.throws(() => code('Preview cost', [input, input]));
});

test('simulated zero, positive and unavailable hiring evidence produce distinct next steps', () => {
  const check = (patch, expected) => {
    const [row] = report(input, [{ ...samples[0], ...patch }]);
    assert.equal(row.review, expected);
    return row;
  };
  const none = check({ openJobs: 0, matchingJobs: 0 }, 'no_openings');
  assert.equal(none.matchingJobs, 0);
  assert.equal(none.jobUrl1, null);
  assert.equal(check({ matchingJobs: 0 }, 'no_match').matchingJobs, 0);
  assert.equal(check({ added7d: 1, matchingAdded7d: 1 }, 'new_matches').matchingAdded7d, 1);
  for (const hiringStatus of ['stale', 'index_unavailable']) {
    const failed = check({ status: 'error', hiringStatus }, 'coverage_error');
    assert.equal(failed.openJobs, null);
    assert.equal(failed.jobTitle1, null);
  }
  check({ status: 'error', hiringStatus: 'skipped', error: 'Target returned HTTP 403' }, 'profile_error');
  check({ matchingJobs: null }, 'incomplete_evidence');
  check({ matchingJobs: 900 }, 'incomplete_evidence');
  check({ jobUrl1: null }, 'incomplete_evidence');
  check({ mode: 'standard' }, 'invalid_result');
});

test('partial or rejected requests preserve one diagnostic per site without copying HTTP error bodies', () => {
  const partial = report(batch, [samples[0], samples[0], samples[1]]);
  assert.deepEqual(partial.map(r => r.review), ['ambiguous_result', 'matches', 'missing_result']);
  assert.equal(report(input, [])[0].review, 'missing_result');
  for (const status of [401, 403, 408, 429, 500, 504]) {
    const results = report(batch, { error: 'excluded' }, status);
    assert.equal(results[0].review, status === 401 || status === 403 ? 'auth' : 'request_error');
    assert.ok(results.every(r => r.openJobs === null));
    assert.doesNotMatch(JSON.stringify(results), /excluded/);
  }
});

test('linked rows require first-party proof, provider sources and no imputed history', () => {
  const direct = samples[2];
  const check = patch => report({ companyUrl: direct.domain }, [{ ...direct, ...patch }])[0];
  for (const patch of [
    { hiringLinkSourceUrl: null }, { hiringLinkSourceUrl: 'https://apify.com.other.com/jobs' },
    { hiringSourceUrls: 'https://jobs.ashbyhq.com.evil.com/apify' }, { hiringSourceUrls: null },
    { matchingAdded7d: 0 }, { added7d: 1 }, { jobFirstSeenAt1: samples[0].jobFirstSeenAt1 },
    { hiringBaselineAt: direct.hiringAsOf }, { hiringVerification: 'index' }, { jobUrl1: null },
    { hiringStatus: 'not_indexed' }, { matchingJobs: direct.openJobs + 1 },
  ]) {
    const row = check(patch);
    assert.equal(row.review, 'incomplete_evidence');
    assert.equal(row.matchingJobs, null);
    assert.equal(row.hiringLinkSourceUrl, null);
    assert.equal(row.jobUrl1, null);
  }
  assert.equal(check({ openJobs: 0, matchingJobs: 0 }).review, 'no_openings');
  assert.equal(check({ matchingJobs: 0 }).review, 'no_match');
});

test('a missing board is unresolved in the default mode, and general research requires explicit opt-out', () => {
  const site = { companyUrl: 'https://apify.com' };
  const unknown = { ...samples[2], hiringStatus: 'not_indexed', openJobs: null, matchingJobs: null,
    jobTitle1: null, jobUrl1: null, hiringLinkSourceUrl: null, hiringVerification: null };
  assert.equal(prepare(site).body.requireHiringEvidence, true);
  for (const reason of ['ambiguous', 'unavailable', 'incomplete', 'blocked', 'not_found', 'unverified']) {
    const row = report(site, [{ ...unknown, status: 'error', hiringVerification: reason }])[0];
    assert.equal(row.review, 'unresolved_board');
    assert.equal(row.matchingJobs, null);
    assert.equal(row.hiringVerification, reason);
  }
  const general = { ...site, requireHiringEvidence: false };
  assert.equal(prepare(general).body.requireHiringEvidence, false);
  assert.match(prepare(general).plan.billingRule, /outside hiring/);
  const [r] = report(general, [unknown]);
  assert.equal(r.review, 'not_indexed');
  assert.equal(r.openJobs, null);
  assert.equal(r.companyName, 'Apify');
});
