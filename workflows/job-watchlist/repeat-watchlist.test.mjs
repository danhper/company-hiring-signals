import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runCli } from './repeat-watchlist.mjs';

const search = {
  searchIndex: false, authorizedSources: true, companyBoards: [], liveCompanyDomains: ['linear.app', 'zero.example'],
  titleKeywords: ['engineer'], maxJobsPerCompany: 1, maxJobs: 2,
};
const actorId = 'VUKmodbh8nS99aNbF';
const startedAt = '2026-12-14T16:00:00.000Z';
const job = {
  domain: 'linear.app', id: 'ashby_1', title: ' \t=HYPERLINK("untrusted")',
  url: 'https://jobs.ashbyhq.com/linear/example',
};

async function setup(t, input = search) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'signalbeam-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dir = path.join(root, 'state');
  const filename = path.join(root, 'input.json');
  const output = [];
  await fs.writeFile(filename, JSON.stringify(input));
  const restore = (fetchFn, argv, env = { APIFY_TOKEN: 'fixture-token' }) => runCli(
    [...argv, '--state', dir],
    { fetchFn, env, stdout: line => output.push(line), stderr: line => output.push(line) },
  );
  const live = ['--live', '--max-charge-usd', '0.0104'];
  return {
    dir, filename, output,
    preview: (fetchFn, argv = [filename]) => restore(fetchFn, argv),
    live: (fetchFn, argv = [filename, ...live], env) => restore(fetchFn, argv, env),
    resume: (fetchFn, argv = []) => restore(fetchFn, ['--resume', ...argv]),
    next: fetchFn => restore(fetchFn, ['--next', ...live]),
    read: name => fs.readFile(path.join(dir, name), 'utf8'),
    saved: name => fs.readFile(path.join(dir, 'runs', 'RunOne', name), 'utf8'),
  };
}

function fake(t, opts = {}) {
  let storedInput = opts.initialInput;
  const requests = [];
  const result = (opts.jobs ?? [job]);
  const id = opts.id ?? 'RunOne';
  const fetchFn = async (url, options) => {
    requests.push({ url, options });
    assert.equal(url.origin, 'https://api.apify.com');
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(url.searchParams.has('token'), false);
    if (options.method === 'POST') {
      assert.equal(url.pathname, '/v2/actors/danhper~ats-remote-jobs-engine/runs');
      assert.equal(url.searchParams.get('maxTotalChargeUsd'), '0.0104');
      assert.equal(url.searchParams.get('waitForFinish'), '0');
      assert.equal(url.searchParams.get('restartOnError'), 'false');
      storedInput = JSON.parse(options.body);
      assert.equal(storedInput.searchIndex, false);
      assert.equal(storedInput.authorizedSources, true);
      await opts.posted?.(storedInput);
      return Response.json({ data: { id } });
    }
    assert.equal(options.method, 'GET');
    assert.equal(options.body, undefined);
    if (url.pathname.startsWith('/v2/actor-runs/')) {
      assert.equal(url.pathname, `/v2/actor-runs/${id}`);
      assert.equal(url.searchParams.get('waitForFinish'), '60');
      return Response.json({ data: {
        id, actId: opts.actorId ?? actorId, status: opts.status ?? 'SUCCEEDED',
        chargedEventCounts: opts.counts,
        defaultKeyValueStoreId: 'Store1', defaultDatasetId: 'Dataset1',
        startedAt: new Date().toISOString(), maxTotalChargeUsd: opts.charge ?? 0.0104,
      } });
    }
    if (url.pathname === '/v2/key-value-stores/Store1/records/INPUT') {
      return Response.json(opts.remoteInput ?? storedInput);
    }
    if (url.pathname === '/v2/key-value-stores/Store1/records/RUN_SUMMARY') {
      if (opts.summaryError) return new Response('Do not print fixture-token here', { status: 503 });
      return Response.json({
        searchIndex: false, liveCompanies: true, hasMoreMatches: false, incomplete: false, chargeLimitReached: false,
        expiredExcludedIds: Math.max(0, storedInput.excludeJobIds.length + result.length - 10_000),
        pushedJobs: result.length, chargedEvents: result.length,
        domainCoverage: [
          { domain: 'linear.app', status: 'current', openJobs: 6, eligibleJobs: 5, checkedAt: startedAt },
          { domain: 'zero.example', status: 'current', openJobs: 0, eligibleJobs: 0, checkedAt: startedAt },
        ],
        ...opts.summary,
      });
    }
    if (url.pathname === '/v2/key-value-stores/Store1/records/NEXT_INPUT') {
      return Response.json({
        ...storedInput, remoteScope: 'any', salaryMatch: 'floor', seniority: 'any',
        keywords: [], excludeKeywords: [], locations: [], includeFullDescription: false,
        excludeJobIds: [...new Set([...storedInput.excludeJobIds, ...result.map(row => row.id)])].slice(-10_000),
        ...opts.rawNext,
      });
    }
    if (url.pathname === '/v2/datasets/Dataset1/items') {
      assert.equal(url.searchParams.get('format'), 'json');
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      return Response.json(result.slice(offset, offset + limit));
    }
    assert.fail(`Unexpected request to ${url.pathname}`);
  };
  return { requests, fetchFn, input: () => storedInput };
}

const failFetch = async () => { assert.fail('This invocation should make no outbound request'); };
const postCount = requests => requests.filter(({ options }) => options.method === 'POST').length;

test('preview and demo are offline and create no state', async t => {
  const ctx = await setup(t);
  assert.equal(await ctx.preview(failFetch), 0);
  assert.match(ctx.output.join(' '), /Offline preview.*2 companies.*engineer/);
  assert.equal(await runCli(['--demo'], { fetchFn: failFetch, stdout: () => {} }), 0);
  assert.equal(await ctx.preview(failFetch, [new URL('call-actor.json', import.meta.url).pathname]), 0);
  await assert.rejects(fs.stat(ctx.dir), { code: 'ENOENT' });
});

test('10 employers reuse the same spending and job limits, and 11 stop before a request', async t => {
  const domains = [...search.liveCompanyDomains, ...Array.from({length:8}, (_, i) => `company${i}.example`)];
  const ctx = await setup(t, {...search, liveCompanyDomains:domains});
  assert.equal(await ctx.preview(failFetch), 0);
  assert.match(ctx.output.join(' '), /10 companies, up to 2 jobs/);
  const unknown = domain => ({domain, status:'unknown', openJobs:null, eligibleJobs:null, checkedAt:null});
  const summary = {domainCoverage:[
    {domain:'linear.app', status:'current', openJobs:6, eligibleJobs:5, checkedAt:startedAt},
    {domain:'zero.example', status:'current', openJobs:0, eligibleJobs:0, checkedAt:startedAt},
    ...domains.slice(2).map(unknown),
  ]};
  const api = fake(t, {summary});
  assert.equal(await ctx.live(api.fetchFn), 0, ctx.output.join(' '));
  assert.equal(postCount(api.requests), 1);
  assert.deepEqual(api.input().liveCompanyDomains, domains);
  assert.equal(api.input().maxJobs, 2);
  assert.equal(api.input().maxJobsPerCompany, 1);
  assert.deepEqual(JSON.parse(await ctx.saved('NEXT_INPUT.json')).liveCompanyDomains, domains);

  const invalid = await setup(t, {...search, liveCompanyDomains:[...domains,'other.example']});
  assert.equal(await invalid.live(failFetch), 1);
  assert.match(invalid.output.join(' '), /1 to 10 employer domains/);
  await assert.rejects(fs.stat(invalid.dir), {code:'ENOENT'});
});

test('explicitly disabled employer memory is the same as the ordinary local watchlist', async t => {
  const ctx = await setup(t, { ...search, skipEmployersFor14Days: false });
  assert.equal(await ctx.preview(failFetch), 0, ctx.output.join('\n'));
  const first = fake(t, {
    posted: async input => assert.equal(Object.hasOwn(input, 'skipEmployersFor14Days'), false),
    rawNext: { skipEmployersFor14Days: false },
  });
  assert.equal(await ctx.live(first.fetchFn), 0, ctx.output.join('\n'));
  assert.equal(postCount(first.requests), 1);
  assert.equal(await ctx.preview(failFetch, ['--next']), 0);
});

test('a named watchlist or enabled employer memory cannot turn into a local order', async t => {
  for (const fields of [
    { watchlistName: 'example' },
    { watchlistName: 'example', skipEmployersFor14Days: true },
    { skipEmployersFor14Days: true },
  ]) {
    const ctx = await setup(t, { ...search, ...fields });
    assert.equal(await ctx.live(failFetch), 1);
    assert.match(ctx.output.join('\n'), /named watchlists.*Apify/i);
    await assert.rejects(fs.stat(ctx.dir), {code: 'ENOENT'});
  }
  for (const flag of [null, 0, 'false']) {
    const ctx = await setup(t, { ...search, skipEmployersFor14Days: flag });
    assert.equal(await ctx.live(failFetch), 1);
    await assert.rejects(fs.stat(ctx.dir), {code: 'ENOENT'});
  }
});

test('invalid ceiling, missing approval, missing token and broader searches make no request', async t => {
  const ctx = await setup(t);
  for (const amount of ['0', '0.009', '0.0099999999999999999', '1e2', 'Infinity', '-1']) {
    assert.equal(await ctx.live(failFetch, [ctx.filename, '--live', '--max-charge-usd', amount]), 1);
  }
  assert.equal(await ctx.live(failFetch, [ctx.filename, '--live']), 1);
  assert.equal(await ctx.live(failFetch, undefined, {}), 1);
  await fs.writeFile(ctx.filename, JSON.stringify({ ...search, liveCompanyDomains: [] }));
  assert.equal(await ctx.live(failFetch), 1);
  await fs.writeFile(ctx.filename, JSON.stringify({ ...search, companyBoards: ['ashby:linear'] }));
  assert.equal(await ctx.live(failFetch), 1);
  await assert.rejects(fs.stat(ctx.dir), { code: 'ENOENT' });
});

test('paid export checkpoints before POST, verifies output and carries filters and IDs', async t => {
  const ctx = await setup(t);
  const first = fake(t, {
    posted: async input => {
      const pending = JSON.parse(await ctx.read('pending.json'));
      assert.deepEqual(pending.input, input);
      assert.equal(pending.ceiling, '0.0104');
      assert.equal(pending.runId, undefined);
    },
  });
  assert.equal(await ctx.live(first.fetchFn), 0, ctx.output.join('\n'));
  assert.equal(postCount(first.requests), 1);
  assert.deepEqual(JSON.parse(await ctx.saved('JOBS.json')), [job]);
  assert.match(await ctx.saved('JOBS.csv'), /"' +=HYPERLINK\(""untrusted""\)"/);
  assert.equal(JSON.parse(await ctx.saved('RUN_SUMMARY.json')).domainCoverage[1].openJobs, 0);
  assert.equal((await fs.stat(ctx.dir)).mode & 0o777, 0o700);
  assert.equal((await fs.stat(path.join(ctx.dir, 'runs', 'RunOne', 'JOBS.csv'))).mode & 0o777, 0o600);
  await assert.rejects(ctx.read('pending.json'), { code: 'ENOENT' });

  assert.equal(await ctx.live(failFetch), 1);
  assert.match(ctx.output.at(-1), /differs from the last verified NEXT_INPUT/);
  assert.equal(await ctx.preview(failFetch, ['--next']), 0);
  const second = fake(t, { id: 'RunTwo', jobs: [] });
  assert.equal(await ctx.next(second.fetchFn), 0, ctx.output.join('\n'));
  assert.equal(postCount(second.requests), 1);
  assert.deepEqual(second.input(), { ...search, excludeJobIds: [job.id] });
  assert.deepEqual(JSON.parse(await ctx.read('runs/RunTwo/JOBS.json')), []);
});

test('a rejected or interrupted read resumes the saved run and never POSTs again', async t => {
  const ctx = await setup(t);
  const first = fake(t, { summaryError: true });
  assert.equal(await ctx.live(first.fetchFn), 1);
  assert.equal(postCount(first.requests), 1);
  assert.equal(JSON.parse(await ctx.read('pending.json')).runId, 'RunOne');
  assert.doesNotMatch(ctx.output.join('\n'), /fixture-token/);
  assert.equal(await ctx.live(failFetch), 1);
  const existing = fake(t, { initialInput: first.input() });
  assert.equal(await ctx.resume(existing.fetchFn), 0, ctx.output.join('\n'));
  assert.equal(postCount(existing.requests), 0);
});

test('manual recovery rejects an unrelated actor or input before adopting an ID', async t => {
  const ctx = await setup(t);
  const first = fake(t, { posted: () => { throw new Error('Network lost after start'); } });
  assert.equal(await ctx.live(first.fetchFn), 1);
  assert.equal(postCount(first.requests), 1);
  assert.match(ctx.output.at(-1), /start may have succeeded/);
  assert.equal(await ctx.resume(failFetch), 1);
  const wrongActor = fake(t, { initialInput: first.input(), actorId: 'notTheActor' });
  assert.equal(await ctx.resume(wrongActor.fetchFn, ['--run-id', 'RunOne']), 1);
  assert.equal(wrongActor.requests.length, 1);
  const wrongInput = fake(t, { initialInput: first.input(), remoteInput: { ...search, maxJobs: 1 } });
  assert.equal(await ctx.resume(wrongInput.fetchFn, ['--run-id', 'RunOne']), 1);
  assert.equal(JSON.parse(await ctx.read('pending.json')).runId, undefined);
  const existing = fake(t, { initialInput: first.input(), status: 'RUNNING' });
  assert.equal(await ctx.resume(existing.fetchFn, ['--run-id', 'RunOne']), 1);
  assert.equal(JSON.parse(await ctx.read('pending.json')).runId, 'RunOne');
  assert.equal(postCount(existing.requests), 0);
});

test('a concurrent process cannot POST against the same checkpoint', async t => {
  const ctx = await setup(t);
  let entered;
  let release;
  const reached = new Promise(resolve => { entered = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  const first = fake(t, { posted: () => { entered(); return held; } });
  const running = ctx.live(first.fetchFn);
  await reached;
  try {
    assert.equal(await ctx.live(failFetch), 1);
    assert.match(ctx.output.at(-1), /locked/);
  } finally {
    release();
  }
  assert.equal(await running, 0);
  assert.equal(postCount(first.requests), 1);
});

test('coverage, next-input, URL and paid row mismatches keep the checkpoint', async t => {
  for (const opts of [
    { summary: { pushedJobs: 0 } }, { summary: { domainCoverage: [] } },
    { rawNext: { liveCompanyDomains: ['linear.app'] } }, { rawNext: { excludeJobIds: [] } },
    { rawNext: { skipEmployersFor14Days: true } }, { rawNext: { watchlistName: 'changed' } },
    { jobs: [{ ...job, url: 'javascript:alert(1)' }] },
    { jobs: [{ ...job, domain: 'zero.example' }] },
    { jobs: [job, { ...job, id: 'ashby_2' }] },
  ]) {
    const ctx = await setup(t);
    const scenario = fake(t, opts);
    assert.equal(await ctx.live(scenario.fetchFn), 1);
    assert.match(ctx.output.at(-1), /Could not verify this export/);
    assert.equal(JSON.parse(await ctx.read('pending.json')).runId, 'RunOne');
    await assert.rejects(ctx.read('latest.json'), { code: 'ENOENT' });
  }
});

test('expired exclusion IDs are archived and reported', async t => {
  const exclusions = Array.from({ length: 10_000 }, (_, i) => `prior_${i}`);
  const ctx = await setup(t, { ...search, excludeJobIds: exclusions });
  const first = fake(t);
  assert.equal(await ctx.live(first.fetchFn), 0, ctx.output.join('\n'));
  assert.deepEqual(JSON.parse(await ctx.saved('EXPIRED_JOB_IDS.json')), [exclusions[0]]);
  assert.deepEqual(JSON.parse(await ctx.saved('NEXT_INPUT.json')).excludeJobIds, [...exclusions.slice(1), job.id]);
  assert.match(ctx.output.join('\n'), /1 exclusion expired/);
});

test('a full history needs a fresh decision before a repeat can charge for a dropped ID', async t => {
  const exclusions = Array.from({ length: 10_000 }, (_, i) => `prior_${i}`);
  const ctx = await setup(t, { ...search, excludeJobIds: exclusions });
  assert.equal(await ctx.live(fake(t).fetchFn), 0, ctx.output.join('\n'));
  const rolled = JSON.parse(await ctx.saved('NEXT_INPUT.json'));
  assert.ok(!rolled.excludeJobIds.includes(exclusions[0]));
  const repeat = fake(t, { id: 'RunTwo', jobs: [{ ...job, id: exclusions[0] }] });
  assert.equal(await ctx.preview(failFetch, ['--next']), 0);
  assert.match(ctx.output.join('\n'), /Older jobs may be charged again/);
  assert.equal(await ctx.next(repeat.fetchFn), 1);
  assert.match(ctx.output.at(-1), /--accept-repeat-risk/);
  await fs.writeFile(ctx.filename, JSON.stringify(rolled));
  assert.equal(await ctx.live(repeat.fetchFn), 1);
  assert.match(ctx.output.at(-1), /--accept-repeat-risk/);
  assert.equal(repeat.requests.length, 0);
  await assert.rejects(ctx.read('pending.json'), { code: 'ENOENT' });
  assert.equal(JSON.parse(await ctx.read('latest.json')).runId, 'RunOne');

  const reviewed = ['--next', '--live', '--max-charge-usd', '0.0104', '--accept-repeat-risk'];
  assert.equal(await ctx.live(repeat.fetchFn, reviewed), 0, ctx.output.join('\n'));
  assert.equal(postCount(repeat.requests), 1);
  assert.deepEqual(repeat.input().excludeJobIds, rolled.excludeJobIds);
  const later = fake(t, { id: 'RunThree', jobs: [] });
  assert.equal(await ctx.next(later.fetchFn), 1);
  assert.equal(later.requests.length, 0);
});

test('acceptance is limited to live repeats with a full history and a fresh ceiling', async t => {
  const ctx = await setup(t);
  const first = fake(t);
  assert.equal(await ctx.live(first.fetchFn), 0);
  const repeat = fake(t, { id: 'RunTwo', jobs: [] });
  for (const argv of [
    ['--next'], ['--next', '--live'], ['--resume'], [ctx.filename, '--live', '--max-charge-usd', '0.01'],
    ['--next', '--live', '--max-charge-usd', '0.01'],
  ]) {
    assert.equal(await ctx.live(repeat.fetchFn, [...argv, '--accept-repeat-risk']), 1);
    await assert.rejects(ctx.read('pending.json'), { code: 'ENOENT' });
  }
  assert.equal(repeat.requests.length, 0);
});

test('a pending repeat cannot preview stale history or trigger a second start', async t => {
  const ctx = await setup(t);
  assert.equal(await ctx.live(fake(t).fetchFn), 0);
  const repeat = fake(t, { id: 'RunTwo', jobs: [], summaryError: true });
  assert.equal(await ctx.next(repeat.fetchFn), 1);
  assert.equal(await ctx.preview(failFetch, ['--next']), 1);
  assert.match(ctx.output.at(-1), /--resume/);
  const recovery = fake(t, { id: 'RunTwo', initialInput: repeat.input(), jobs: [] });
  assert.equal(await ctx.resume(recovery.fetchFn), 0, ctx.output.join('\n'));
  assert.equal(postCount(recovery.requests), 0);
  assert.equal(await ctx.preview(failFetch, ['--next']), 0);
});

test('a mismatched job charge never advances the exclusions and recovery reads only', async t => {
  for (const opts of [
    { summary: { chargedEvents: 0 } }, { summary: { chargedEvents: 2 } },
    { summary: { chargedEvents: undefined } }, { summary: { chargedEvents: '1' } },
    { counts: { 'job-result': 2 } }, { counts: { 'job-result': 0 } },
    { counts: {} }, { counts: [] }, { counts: { 'apify-default-dataset-item': 1 } },
    { counts: { 'job-result': '1' } }, { jobs: [], counts: { 'job-result': 1 } },
  ]) {
    const ctx = await setup(t);
    const first = fake(t, opts);
    assert.equal(await ctx.live(first.fetchFn), 1);
    assert.match(ctx.output.at(-1), /event count/);
    assert.equal(JSON.parse(await ctx.read('pending.json')).runId, 'RunOne');
    await assert.rejects(ctx.read('latest.json'), { code: 'ENOENT' });
    const corrected = fake(t, {
      initialInput: first.input(), jobs: opts.jobs,
      counts: { 'job-result': opts.jobs ? 0 : 1, 'apify-default-dataset-item': 42 },
    });
    assert.equal(await ctx.resume(corrected.fetchFn), 0, ctx.output.join('\n'));
    assert.equal(postCount(corrected.requests), 0);
  }
});

test('terminal failures save an ID and status but do not advance the verified input', async t => {
  const ctx = await setup(t);
  const failed = fake(t, { status: 'FAILED' });
  assert.equal(await ctx.live(failed.fetchFn), 1);
  assert.deepEqual(JSON.parse(await ctx.read('recovery.json')), { runId: 'RunOne', status: 'FAILED' });
  await assert.rejects(ctx.read('latest.json'), { code: 'ENOENT' });
  assert.equal(await ctx.live(failFetch), 1);
});

test('a refused start can be corrected, but timeouts and uncertain failures keep the journal', async t => {
  for (const status of [400,401,403,404,422,408,500,502]) {
    const ctx = await setup(t);
    let starts = 0;
    const refuse = async (_url, {method}) => {
      assert.equal(method, 'POST');
      starts++;
      return new Response('private upstream details', {status});
    };
    assert.equal(await ctx.live(refuse), 1);
    assert.equal(starts, 1);
    assert.doesNotMatch(ctx.output.join(' '), /private upstream details|fixture-token/);
    if ([408,500,502].includes(status)) {
      assert.equal(JSON.parse(await ctx.read('pending.json')).runId, undefined);
      assert.equal(await ctx.live(refuse), 1);
      assert.equal(starts, 1);
    } else {
      await assert.rejects(ctx.read('pending.json'), {code: 'ENOENT'});
      assert.equal(await ctx.live(refuse), 1);
      assert.equal(starts, 2);
    }
  }
});

test('old searches, unconfirmed requests and combinations with the demo cannot create a paid run', async t => {
  for (const fields of [
    { authorizedSources: undefined }, { authorizedSources: 'true' }, { authorizedSources: false },
    { newWithinDays: 7 }, { companyDomains: ['extra.example'] }, {searchIndex: true},
    { liveCompanyDomains: ['careers.example'] }, { liveCompanyDomains: ['careers.example','shop.example'] },
    { liveCompanyDomains: ['shop.example','WWW.SHOP.EXAMPLE'] }, { liveCompanyDomains: ['shop.example','uk.shop.example'] },
    { liveCompanyDomains: ['api.smartrecruiters.com'] }, { liveCompanyDomains: ['www.careers.example'] },
  ]) {
    const ctx = await setup(t, {...search,...fields});
    let calls = 0;
    assert.equal(await ctx.live(async()=>{calls++;throw new Error('no');}), 1);
    assert.equal(calls, 0);
    await assert.rejects(fs.stat(ctx.dir), {code:'ENOENT'});
  }
  const ctx = await setup(t, { searchIndex:true, companyDomains:['linear.app'], maxJobsPerCompany:1, maxJobs:1 });
  assert.equal(await ctx.live(failFetch), 1);
  assert.match(ctx.output.at(-1), /paused/);
  assert.equal(await ctx.live(failFetch, [new URL('call-actor.json',import.meta.url).pathname,'--live','--max-charge-usd','0.01']), 1);
  assert.match(ctx.output.at(-1), /demo offline/);
  await assert.rejects(fs.stat(ctx.dir), {code:'ENOENT'});
});

test('cannot silently renew permission from another mode, sample or unapproved next input', async t => {
  for (const opts of [
    {summary:{liveCompanies: false}}, {summary:{sample:true}}, {summary:{searchIndex:true}},
    {rawNext:{authorizedSources:false}}, {rawNext:{companyDomains:['new.example']}},
    {rawNext:{liveCompanyDomains:['other.example']}},
  ]) {
    const ctx = await setup(t), api = fake(t,opts);
    assert.equal(await ctx.live(api.fetchFn), 1);
    assert.equal(postCount(api.requests), 1);
    await ctx.read('pending.json');
    assert.equal(await ctx.next(api.fetchFn), 1);
    assert.equal(postCount(api.requests), 1);
  }
});

test('an outstanding legacy run can be read once but can never start a new search', async t => {
  const legacy = {searchIndex:true,companyBoards:[],companyDomains:search.liveCompanyDomains,
    titleKeywords:['engineer'],maxJobsPerCompany:1,maxJobs:2,excludeJobIds:[]};
  const ctx = await setup(t,legacy);
  await fs.mkdir(ctx.dir,{mode:0o700});
  const checkpoint = {version:1,actor:'danhper/ats-remote-jobs-engine',runId:'RunOne',
    createdAt:new Date().toISOString(),ceiling:'0.0104',input:legacy};
  await fs.writeFile(path.join(ctx.dir,'pending.json'),JSON.stringify(checkpoint),{mode:0o600});
  const api = fake(t,{initialInput:legacy,summary:{searchIndex:true,liveCompanies:undefined,chargedEvents:undefined}});
  assert.equal(await ctx.resume(api.fetchFn),0,ctx.output.join(' '));
  assert.equal(JSON.parse(await ctx.saved('JOBS.json'))[0].id,job.id);
  assert.equal(await ctx.next(api.fetchFn),1);
  assert.match(ctx.output.at(-1),/paused/);
  assert.equal(postCount(api.requests),0);
});
