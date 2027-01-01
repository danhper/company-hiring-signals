import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const ACTOR = 'danhper/ats-remote-jobs-engine';
const ACTOR_ID = 'VUKmodbh8nS99aNbF';
const API = 'https://api.apify.com/v2';
const DEFAULT_STATE = '.signalbeam-watchlist';
const EXCLUSION_LIMIT = 10_000;
const FULL_HISTORY = 'The 10,000-ID history is full. Older jobs may be charged again. Review RUN_SUMMARY.json and any EXPIRED_JOB_IDS.json before using --next --live with --accept-repeat-risk and a charge ceiling.';
const PENDING = 'A run is already pending. Use --resume with the same state directory.';
const ACTIVE = new Set(['READY', 'RUNNING', 'TIMING-OUT', 'ABORTING']);
const TERMINAL = new Set(['SUCCEEDED', 'FAILED', 'TIMED-OUT', 'ABORTED']);
const APIFY_ID = /^[a-zA-Z0-9]{1,64}$/;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const CONTROLS = /[\u0000-\u001f\u007f-\u009f]/;

const HELP = `node workflows/job-watchlist/repeat-watchlist.mjs <input.json> [--live --max-charge-usd 0.01]
node workflows/job-watchlist/repeat-watchlist.mjs --next [--live --max-charge-usd 0.01 [--accept-repeat-risk]]
node workflows/job-watchlist/repeat-watchlist.mjs --resume [--run-id RUN_ID]
node workflows/job-watchlist/repeat-watchlist.mjs --demo

Use --state DIR to select a private local directory. The default is ${DEFAULT_STATE}.
At 10,000 saved IDs, earlier jobs may be charged again. Review the history before accepting this risk.
The shared job index is paused. Only use sites you are authorized to check.
Set APIFY_TOKEN in your environment for --live or --resume.`;

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const within = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const validId = value => typeof value === 'string' && APIFY_ID.test(value);
const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value));

function strings(value, key, limit) {
  if (!Array.isArray(value) || value.length > limit ||
      value.some(item => typeof item !== 'string' || !item.trim() || item.length > 128 || CONTROLS.test(item))) {
    throw new Error(`Invalid ${key}. Use up to ${limit} nonempty strings of at most 128 characters.`);
  }
  return [...new Set(value.map(item => item.trim()))];
}

// The Actor adds these defaults to NEXT_INPUT. Reject other settings so pasted
// input cannot silently broaden or otherwise change the supported watchlist.
const DEFAULTS = {
  companyBoards: [], remoteBoards: [], keywords: [], excludeKeywords: [], locations: [],
  skipEmployersFor14Days: false,
  remoteScope: 'any', seniority: 'any', salaryMatch: 'floor', includeFullDescription: false,
};
const WATCHLIST_FIELDS = new Set([
  'searchIndex', 'companyDomains', 'maxJobsPerCompany', 'maxJobs',
  'titleKeywords', 'newWithinDays', 'excludeJobIds',
]);

// Only read old checkpoints to recover an existing, already-started run.
function normalizeLegacy(input) {
  if (!isObject(input) || input.searchIndex !== true) {
    throw new Error('Use a company watchlist export with searchIndex set to true.');
  }
  if (Object.hasOwn(input, 'watchlistName') || input.skipEmployersFor14Days === true) {
    throw new Error('Use named watchlists and the 14-day employer filter on Apify. Local history remembers job IDs only. Never remove a watchlist name to retry a paid run.');
  }
  for (const key of Object.keys(input)) {
    if (WATCHLIST_FIELDS.has(key)) continue;
    if (!Object.hasOwn(DEFAULTS, key) || !isDeepStrictEqual(input[key], DEFAULTS[key])) {
      throw new Error('Use the watchlist export fields and keep companyBoards empty.');
    }
  }
  if (!Array.isArray(input.companyDomains) || !within(input.companyDomains.length, 1, 500)) {
    throw new Error('Supply 1 to 500 employer domains.');
  }
  const domains = input.companyDomains.map(item => typeof item === 'string'
    ? item.trim().toLowerCase().replace(/^www\./, '') : '');
  if (domains.some(domain => domain.length > 253 || !DOMAIN.test(domain))) {
    throw new Error('Supply bare employer domains such as linear.app.');
  }
  if (!within(input.maxJobs, 1, 5000) || !within(input.maxJobsPerCompany, 1, 5000)) {
    throw new Error('Set both job caps to whole numbers from 1 to 5,000.');
  }
  if (Object.hasOwn(input, 'newWithinDays') && !within(input.newWithinDays, 1, 365)) {
    throw new Error('Set newWithinDays to a whole number from 1 to 365 or omit it.');
  }
  return {
    searchIndex: true,
    companyBoards: [],
    companyDomains: [...new Set(domains)],
    maxJobsPerCompany: input.maxJobsPerCompany,
    maxJobs: input.maxJobs,
    titleKeywords: strings(Object.hasOwn(input, 'titleKeywords') ? input.titleKeywords : [], 'titleKeywords', 100),
    ...(input.newWithinDays === undefined ? {} : { newWithinDays: input.newWithinDays }),
    excludeJobIds: strings(Object.hasOwn(input, 'excludeJobIds') ? input.excludeJobIds : [], 'excludeJobIds', EXCLUSION_LIMIT),
  };
}

const LIVE_FIELDS = new Set([
  'searchIndex', 'liveCompanyDomains', 'authorizedSources', 'maxJobsPerCompany',
  'maxJobs', 'titleKeywords', 'excludeJobIds',
]);
const PAUSED = 'The shared job index is paused. Use --resume for a pending run or start a separate local list of authorized websites.';
const DEMO = 'careers.example';
const domainsFor = input => input.searchIndex ? input.companyDomains : input.liveCompanyDomains;

function normalizeInput(input) {
  if (input?.searchIndex === true) return normalizeLegacy(input);
  if (!isObject(input) || input.searchIndex !== false) throw new Error('Set searchIndex to false.');
  if (Object.hasOwn(input, 'watchlistName') || input.skipEmployersFor14Days === true) {
    throw new Error('Named watchlists are paused on Apify. Use a separate local list for authorized checks.');
  }
  for (const key of Object.keys(input)) {
    if (LIVE_FIELDS.has(key)) continue;
    if (!Object.hasOwn(DEFAULTS, key) || !isDeepStrictEqual(input[key], DEFAULTS[key])) {
      throw new Error('Only use the supported website fields. A paused index filter cannot be converted to a website check.');
    }
  }
  const sites = input.liveCompanyDomains;
  if (!Array.isArray(sites) || !within(sites.length, 1, 10)) throw new Error('Supply 1 to 10 employer domains.');
  const normalized = [];
  for (const entry of sites) {
    const raw = typeof entry === 'string' ? entry.trim().toLowerCase() : '';
    const domain = raw.replace(/^www\./, '');
    if (domain.length > 253 || !DOMAIN.test(domain) || domain.startsWith('www.') ||
        /(^|\.)smartrecruiters\.com$/.test(domain) ||
        (/(^|\.)careers\.example$/.test(domain) && (raw !== DEMO || sites.length !== 1)) ||
        normalized.some(other => domain === other || domain.endsWith('.' + other) || other.endsWith('.' + domain))) {
      throw new Error('Check each bare domain. Avoid duplicates, overlapping sites, SmartRecruiters and mixed demo inputs.');
    }
    normalized.push(domain);
  }
  const demo = normalized[0] === DEMO;
  if (input.authorizedSources !== !demo) {
    throw new Error('Only use authorizedSources set to true with explicit permission for every site and linked board. Use false for the demo.');
  }
  if (!within(input.maxJobs, 1, 5000) || !within(input.maxJobsPerCompany, 1, 5000)) {
    throw new Error('Set both job caps to whole numbers from 1 to 5,000.');
  }
  return {
    searchIndex: false, companyBoards: [], authorizedSources: input.authorizedSources,
    liveCompanyDomains: normalized, maxJobsPerCompany: input.maxJobsPerCompany, maxJobs: input.maxJobs,
    titleKeywords: strings(Object.hasOwn(input, 'titleKeywords') ? input.titleKeywords : [], 'titleKeywords', 100),
    excludeJobIds: strings(Object.hasOwn(input, 'excludeJobIds') ? input.excludeJobIds : [], 'excludeJobIds', EXCLUSION_LIMIT),
  };
}

function requireLive(input) {
  if (input.searchIndex !== false) throw new Error(PAUSED);
  if (input.authorizedSources !== true || input.liveCompanyDomains.includes(DEMO)) {
    throw new Error('Keep the fictional demo offline. Choose your own authorized sites for a live run.');
  }
}

function importedInput(raw) {
  if (isObject(raw) && Object.hasOwn(raw, 'input')) {
    if (raw.actor !== ACTOR || Object.keys(raw).some(key => !['actor', 'input', 'waitSecs', 'callOptions'].includes(key))) {
      throw new Error(`Use the call-actor.json example for ${ACTOR} or a watchlist export.`);
    }
    return normalizeInput(raw.input);
  }
  return normalizeInput(raw);
}

function chargeCeiling(value) {
  const canonical = s => s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) ||
      Number(value) < 0.01 || !Number.isFinite(Number(value)) ||
      canonical(value) !== String(Number(value))) {
    throw new Error('Use a USD ceiling of at least 0.01 as a plain decimal that can be sent exactly.');
  }
  return value;
}

function argumentsFor(argv) {
  const flags = new Set(['--live', '--next', '--resume', '--demo', '--help', '--accept-repeat-risk']);
  const options = new Set(['--state', '--run-id', '--max-charge-usd']);
  const args = new Map();
  let filename;
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i];
    if (args.has(word)) throw new Error('Use each option only once.');
    if (flags.has(word)) args.set(word, true);
    else if (options.has(word)) {
      const value = argv[++i];
      if (!value || value.startsWith('--')) throw new Error(`Supply a value for ${word}.`);
      args.set(word, value);
    } else if (!word.startsWith('-') && !filename) filename = word;
    else throw new Error('Unrecognized arguments. Use --help for examples.');
  }

  const demo = args.has('--demo');
  const next = args.has('--next');
  const live = args.has('--live');
  const resume = args.has('--resume');
  const help = args.has('--help') || argv.length === 0;
  const runId = args.get('--run-id');
  const ceiling = args.has('--max-charge-usd') ? chargeCeiling(args.get('--max-charge-usd')) : undefined;
  if (help) return { help };
  if ([Boolean(filename), demo, next, resume].filter(Boolean).length !== 1 ||
      (demo && args.size !== 1) || (resume && (live || ceiling)) ||
      (runId && (!resume || !validId(runId)))) {
    throw new Error('Choose one input file, --next, --resume or --demo. Use --help for examples.');
  }
  const acceptRepeatRisk = args.has('--accept-repeat-risk');
  if (acceptRepeatRisk && !(next && live)) throw new Error('Only use --accept-repeat-risk for a reviewed --next --live run.');
  if (live && !ceiling) throw new Error('For each new paid run, supply --max-charge-usd explicitly.');
  return {
    filename, demo, next, live, resume, runId, ceiling, acceptRepeatRisk,
    stateDir: path.resolve(args.get('--state') ?? DEFAULT_STATE),
  };
}

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`Invalid JSON in ${path.basename(file)}.`);
    throw error;
  }
}

async function privateDir(dir, create = false) {
  if (create) {
    try {
      await fs.mkdir(dir, { mode: 0o700 });
      await syncDir(path.dirname(dir));
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  const meta = await fs.lstat(dir);
  if (!meta.isDirectory() || (meta.mode & 0o077) !== 0 || meta.uid !== process.getuid?.()) {
    throw new Error('Use a private directory owned by this user with permissions 700.');
  }
}

async function privateJson(file, optional = false) {
  try {
    const meta = await fs.lstat(file);
    if (!meta.isFile() || (meta.mode & 0o077) !== 0 || meta.uid !== process.getuid()) {
      throw new Error(`Check ownership and permissions on ${path.basename(file)}. Use a regular private file.`);
    }
    return await readJson(file);
  } catch (error) {
    if (optional && error.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function syncDir(dir) {
  const handle = await fs.open(dir, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function writePrivate(file, text) {
  const handle = await fs.open(file, 'wx', 0o600);
  try {
    await handle.writeFile(text, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
}

const json = data => `${JSON.stringify(data, null, 2)}\n`;

async function saveCheckpoint(dir, name, data) {
  const temporary = path.join(dir, `.${name}-${randomUUID()}`);
  try {
    await writePrivate(temporary, json(data));
    await fs.rename(temporary, path.join(dir, name));
    await syncDir(dir);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

async function underLock(dir, action) {
  await privateDir(dir, true);
  const lock = path.join(dir, 'lock');
  try {
    await writePrivate(lock, `${process.pid}\n`);
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new Error('This state directory is locked. See the guide for recovering a lock after an interruption.');
    }
    throw error;
  }
  try {
    return await action();
  } finally {
    await fs.unlink(lock);
  }
}

function apifyClient(fetchFn, token) {
  return async (endpoint, { query = {}, input } = {}) => {
    const url = new URL(`${API}/${endpoint}`);
    url.search = new URLSearchParams(query);
    let response;
    try {
      response = await fetchFn(url, {
        method: input === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(input === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: input === undefined ? undefined : JSON.stringify(input),
        redirect: 'error',
        signal: AbortSignal.timeout(70_000),
      });
    } catch {
      throw new Error('Could not connect to the Apify API or the request timed out.');
    }
    if (!response.ok || response.redirected) {
      await response.body?.cancel().catch(() => {});
      const error = new Error(`Apify API returned HTTP ${response.status}.`);
      // A definitive refusal from the start endpoint cannot represent an
      // accepted run. All uncertain failures keep the journal for recovery.
      if (input !== undefined && !response.redirected && [400, 401, 403, 404, 422].includes(response.status)) {
        error.startRejected = true;
      }
      throw error;
    }
    try {
      return await response.json();
    } catch {
      throw new Error('Apify API returned invalid JSON.');
    }
  };
}

function verifyRun(run, id, pending, manual) {
  if (run?.id !== id || run.actId !== ACTOR_ID) {
    throw new Error('The run ID does not belong to the SignalBeam jobs Actor.');
  }
  if (!ACTIVE.has(run.status) && !TERMINAL.has(run.status)) {
    throw new Error('Apify returned an unrecognized run status.');
  }
  if (manual && (!validTime(run.startedAt) || Date.parse(run.startedAt) < Date.parse(pending.createdAt) - 5_000)) {
    throw new Error('The supplied run started before this checkpoint.');
  }
  const cap = run.options?.maxTotalChargeUsd ?? run.maxTotalChargeUsd;
  if (cap !== undefined && Number(cap) !== Number(pending.ceiling)) {
    throw new Error('The run charge ceiling differs from the approved ceiling.');
  }
}

function safeLink(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || CONTROLS.test(value)) return false;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return Boolean(url.hostname && !url.username && !url.password);
}

function verifyExport(input, jobs, summary, rawNext, counts) {
  const invalid = message => { throw new Error(`Could not verify this export. ${message}`); };
  if (!isObject(summary) || summary.searchIndex !== input.searchIndex ||
      (!input.searchIndex && (summary.liveCompanies !== true || summary.sample === true)) ||
      typeof summary.incomplete !== 'boolean' ||
      typeof summary.chargeLimitReached !== 'boolean' || typeof summary.hasMoreMatches !== 'boolean' ||
      !within(summary.pushedJobs, 0, input.maxJobs) || !Array.isArray(jobs) ||
      jobs.length !== summary.pushedJobs || !Array.isArray(summary.domainCoverage) ||
      summary.domainCoverage.length !== domainsFor(input).length) {
    invalid('RUN_SUMMARY does not agree with the watchlist and result count.');
  }

  // Saved exports have the Actor's summary. A fresh retrieval can also
  // check Apify's event map. Retired index exports predate this check.
  if (!input.searchIndex) {
    const inconsistent = counts != null && (!isObject(counts) ||
      (Object.hasOwn(counts, 'job-result') ? counts['job-result'] : 0) !== jobs.length);
    if (summary.chargedEvents !== jobs.length || inconsistent) {
      invalid('The job-result event count disagrees with the exported rows. Check this run in Apify before continuing.');
    }
  }

  const coverage = new Map();
  for (const row of summary.domainCoverage) {
    const current = row?.status === 'current' && validTime(row.checkedAt) &&
      within(row.openJobs, 0, Number.MAX_SAFE_INTEGER) && within(row.eligibleJobs, 0, row.openJobs);
    const unknown = row?.status === 'unknown' && row.checkedAt === null && row.openJobs === null && row.eligibleJobs === null;
    if ((!current && !unknown) || !domainsFor(input).includes(row.domain) || coverage.has(row.domain)) {
      invalid('RUN_SUMMARY has inconsistent company coverage.');
    }
    coverage.set(row.domain, current ? row.eligibleJobs : 0);
  }

  const excluded = new Set(input.excludeJobIds);
  const counted = new Map();
  for (const row of jobs) {
    if (!isObject(row) || typeof row.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(row.id) ||
        excluded.has(row.id) || !coverage.has(row.domain) ||
        typeof row.title !== 'string' || !row.title.trim() || !safeLink(row.url)) {
      invalid('A job is outside the watchlist, duplicated, previously excluded or has an invalid URL.');
    }
    excluded.add(row.id);
    const count = (counted.get(row.domain) ?? 0) + 1;
    if (count > input.maxJobsPerCompany || count > coverage.get(row.domain)) {
      invalid('A result exceeds its company cap or verified coverage.');
    }
    counted.set(row.domain, count);
  }

  const ordered = [...excluded];
  const expired = ordered.slice(0, Math.max(0, ordered.length - EXCLUSION_LIMIT));
  const expected = { ...input, excludeJobIds: ordered.slice(expired.length) };
  let verifiedNext;
  try {
    verifiedNext = normalizeInput(rawNext);
  } catch {
    invalid('NEXT_INPUT has unsupported settings. Keep the checkpoint and inspect the existing run before continuing.');
  }
  if (!isDeepStrictEqual(verifiedNext, expected) || summary.expiredExcludedIds !== expired.length) {
    invalid('NEXT_INPUT changes the search or disagrees with the delivered and expired IDs.');
  }
  return { next: expected, expired };
}

function csv(jobs) {
  const field = value => {
    const clean = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
    const safe = /^[\s=+@-]/.test(clean) ? `'${clean}` : clean;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return [
    ['domain', 'id', 'title', 'url'],
    ...jobs.map(row => [row.domain, row.id, row.title, row.url]),
  ].map(row => row.map(field).join(',')).join('\r\n') + '\r\n';
}

async function readJobs(api, run, pushed) {
  const endpoint = `datasets/${run.defaultDatasetId}/items`;
  const jobs = [];
  // Read one extra item to catch a stale summary without ignoring paid rows.
  for (let offset = 0; offset <= pushed;) {
    const limit = Math.min(500, pushed - offset + 1);
    const page = await api(endpoint, { query: { offset, limit, format: 'json', clean: 'false' } });
    if (!Array.isArray(page) || page.length > limit) throw new Error('Unrecognized Apify dataset page.');
    jobs.push(...page);
    if (page.length < limit) break;
    offset += page.length;
  }
  return jobs;
}

async function savedRun(dir, id) {
  const runs = path.join(dir, 'runs');
  const runDir = path.join(runs, id);
  await privateDir(runs);
  await privateDir(runDir);
  const [rawInput, jobs, summary, rawNext] = await Promise.all(
    ['INPUT.json', 'JOBS.json', 'RUN_SUMMARY.json', 'NEXT_INPUT.json'].map(name => privateJson(path.join(runDir, name))),
  );
  return { rawInput, jobs, summary, rawNext };
}

async function latestInput(dir) {
  const latest = await privateJson(path.join(dir, 'latest.json'), true);
  if (latest === undefined) {
    const runs = path.join(dir, 'runs');
    try {
      await privateDir(runs);
      if ((await fs.readdir(runs)).length) {
        throw new Error('Local run files exist without a latest pointer. Review your state before continuing.');
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return undefined;
  }
  if (!validId(latest?.runId)) throw new Error('Invalid local run pointer. Review your state directory.');
  const { rawInput, jobs, summary, rawNext } = await savedRun(dir, latest.runId);
  return verifyExport(normalizeInput(rawInput), jobs, summary, rawNext).next;
}

async function saveExport(dir, id, data, expired) {
  const runs = path.join(dir, 'runs');
  await privateDir(runs, true);
  const runDir = path.join(runs, id);
  try {
    const previous = await savedRun(dir, id);
    if (!isDeepStrictEqual(previous, data)) throw new Error('The saved export differs from the remote run.');
    return runDir;
  } catch (error) {
    // Only a missing run directory permits a new export.
    if (error.code !== 'ENOENT' || error.path !== runDir) throw error;
  }
  const staging = await fs.mkdtemp(path.join(runs, '.writing-'));
  try {
    const { rawInput, jobs, summary, rawNext } = data;
    const contents = {
      'INPUT.json': json(rawInput), 'JOBS.json': json(jobs), 'JOBS.csv': csv(jobs),
      'RUN_SUMMARY.json': json(summary), 'NEXT_INPUT.json': json(rawNext),
    };
    if (expired.length) contents['EXPIRED_JOB_IDS.json'] = json(expired);
    for (const [name, text] of Object.entries(contents)) await writePrivate(path.join(staging, name), text);
    await syncDir(staging);
    await fs.rename(staging, runDir);
    await syncDir(runs);
    return runDir;
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}

async function retrieve(api, dir, pending, requestedId, stdout) {
  const id = pending.runId ?? requestedId;
  if (!id) throw new Error('Check Apify Runs for the existing start and pass its ID with --resume --run-id.');
  if (requestedId && requestedId !== id) throw new Error('Use the run ID already recorded in the checkpoint.');
  const manual = !pending.runId;
  const response = await api(`actor-runs/${id}`, { query: { waitForFinish: '60' } });
  const run = response?.data;
  verifyRun(run, id, pending, manual);

  if (!validId(run.defaultKeyValueStoreId)) throw new Error('Apify did not identify the run’s key-value store.');
  const record = name => api(`key-value-stores/${run.defaultKeyValueStoreId}/records/${name}`);
  const rawInput = await record('INPUT');
  if (!isDeepStrictEqual(normalizeInput(rawInput), pending.input)) {
    throw new Error('The Apify INPUT differs from the checkpoint. Check the run ID and original input in Apify.');
  }
  if (manual) {
    pending.runId = id;
    await saveCheckpoint(dir, 'pending.json', pending);
  }

  if (ACTIVE.has(run.status)) {
    stdout(`Run ${id} is ${run.status}. Use --resume again with the same state directory.`);
    return 1;
  }
  if (run.status !== 'SUCCEEDED') {
    await saveCheckpoint(dir, 'recovery.json', { runId: id, status: run.status });
    throw new Error(`Run ${id} is ${run.status}. Review any partial rows and run records in Apify before another paid check.`);
  }

  if (!validId(run.defaultDatasetId)) throw new Error('Apify did not identify the run’s dataset.');
  const [summary, rawNext] = await Promise.all([record('RUN_SUMMARY'), record('NEXT_INPUT')]);
  if (!within(summary?.pushedJobs, 0, pending.input.maxJobs)) {
    throw new Error('RUN_SUMMARY did not provide a valid result count.');
  }
  const jobs = await readJobs(api, run, summary.pushedJobs);
  const { expired } = verifyExport(pending.input, jobs, summary, rawNext, run.chargedEventCounts);
  const runDir = await saveExport(dir, id, { rawInput, jobs, summary, rawNext }, expired);
  await saveCheckpoint(dir, 'latest.json', { runId: id });
  await fs.unlink(path.join(dir, 'pending.json'));
  await syncDir(dir);

  const current = summary.domainCoverage.filter(row => row.status === 'current').length;
  stdout(`Saved ${jobs.length} job rows from run ${id} in ${runDir}`);
  stdout(`Checked coverage for ${current} of ${domainsFor(pending.input).length} companies. See RUN_SUMMARY.json.`);
  if (summary.incomplete) stdout('The Actor reported incomplete coverage. Review RUN_SUMMARY.json.');
  if (summary.chargeLimitReached) stdout('The Actor reached the charge limit.');
  if (summary.hasMoreMatches) stdout('More matches may be available in a later check.');
  if (expired.length) stdout(`${expired.length} exclusion${expired.length === 1 ? "" : "s"} expired and may qualify again. See EXPIRED_JOB_IDS.json.`);
  return 0;
}

async function startOrResume(args, fileInput, api, stdout) {
  const dir = args.stateDir;
  return underLock(dir, async () => {
    let pending = await privateJson(path.join(dir, 'pending.json'), true);
    if (pending !== undefined) {
      if (!args.resume) throw new Error(PENDING);
      if (!isObject(pending) || pending.version !== 1 || pending.actor !== ACTOR ||
          !validTime(pending.createdAt) || (pending.runId !== undefined && !validId(pending.runId))) {
        throw new Error('The local checkpoint is invalid. Review it and your Apify Runs before continuing.');
      }
      chargeCeiling(pending.ceiling);
      pending.input = normalizeInput(pending.input);
    } else {
      if (args.resume) throw new Error('There is no pending run in this state directory.');
      const prior = await latestInput(dir);
      const input = args.next ? prior : fileInput;
      if (!input) throw new Error('Run your first approved watchlist export before using --next.');
      requireLive(input);
      if (prior && !isDeepStrictEqual(input, prior)) {
        throw new Error('This input differs from the last verified NEXT_INPUT. Use --next to keep your filters and exclusions.');
      }
      // A full rolling list can stay full even when this check delivered no jobs.
      // Require a fresh decision for every repeat, including pasted NEXT_INPUT.
      const fullHistory = prior?.excludeJobIds.length === EXCLUSION_LIMIT;
      if (fullHistory && !args.acceptRepeatRisk) throw new Error(FULL_HISTORY);
      if (!fullHistory && args.acceptRepeatRisk) throw new Error('Remove --accept-repeat-risk until the 10,000-ID history is full.');
      showPlan(input, args.ceiling, stdout, 'Approved input');
      pending = { version: 1, actor: ACTOR, createdAt: new Date().toISOString(), ceiling: args.ceiling, input };
      await saveCheckpoint(dir, 'pending.json', pending);
      try {
        const result = await api('actors/danhper~ats-remote-jobs-engine/runs', {
          query: { waitForFinish: '0', maxTotalChargeUsd: args.ceiling, restartOnError: 'false' },
          input,
        });
        if (!validId(result?.data?.id)) throw new Error('Apify did not return a valid run ID.');
        pending.runId = result.data.id;
        await saveCheckpoint(dir, 'pending.json', pending);
      } catch (error) {
        if (error.startRejected && !pending.runId) {
          await fs.unlink(path.join(dir, 'pending.json'));
          await syncDir(dir);
          throw new Error(`${error.message} Apify rejected the start. Check your input, permissions and account before trying again.`);
        }
        throw new Error(`${error.message} The start may have succeeded. Check Apify Runs and use --resume with the run ID.`);
      }
    }
    try {
      return await retrieve(api, dir, pending, args.runId, stdout);
    } catch (error) {
      throw new Error(`${error.message} Your checkpoint is saved. Use --resume with the same state directory to try retrieval again.`);
    }
  });
}

function showPlan(input, ceiling, stdout, heading) {
  if (input.searchIndex) throw new Error(PAUSED);
  if (!input.authorizedSources) {
    stdout('Offline preview of two fictional engineering listings. The demo has no job-result charges.');
    return;
  }
  const max = Math.min(input.maxJobs, input.maxJobsPerCompany * input.liveCompanyDomains.length);
  const exposed = Math.max(0, input.excludeJobIds.length + max - EXCLUSION_LIMIT);
  stdout(`${heading}. ${input.liveCompanyDomains.length} companies, up to ${max} jobs and ${input.maxJobsPerCompany} per company.`);
  stdout(`Skipping ${input.excludeJobIds.length} previously delivered IDs.`);
  if (input.titleKeywords.length) stdout(`Title filters ${JSON.stringify(input.titleKeywords)}`);
  stdout(`At $0.002 per job, up to $${(max * 0.002).toFixed(3)} in job-result charges.`);
  if (ceiling) stdout(`Apify event charge ceiling $${ceiling}.`);
  if (exposed) stdout(`Up to ${exposed} oldest exclusions could expire at the 10,000-ID Actor limit.`);
}

export async function runCli(argv, {
  env = process.env, fetchFn = globalThis.fetch, stdout = console.log, stderr = console.error,
} = {}) {
  try {
    const args = argumentsFor(argv);
    if (args.help) {
      stdout(HELP);
      return 0;
    }
    const file = args.demo ? new URL('call-actor.json', import.meta.url) : args.filename;
    const fileInput = file ? importedInput(await readJson(file)) : undefined;
    if (fileInput && args.live) requireLive(fileInput);
    if (args.live || args.resume) {
      if (typeof process.getuid !== 'function') throw new Error('Use macOS, Linux or WSL for private local state.');
      const token = env.APIFY_TOKEN;
      if (typeof token !== 'string' || !token || /\s|[^\x21-\x7e]/.test(token)) {
        throw new Error('Set APIFY_TOKEN in your environment before contacting Apify.');
      }
      return await startOrResume(args, fileInput, apifyClient(fetchFn, token), stdout);
    }
    const input = args.next ? await previewNext(args.stateDir) : fileInput;
    showPlan(input, args.ceiling, stdout, args.demo ? 'Offline demo' : 'Offline preview');
    if (args.next && input.excludeJobIds.length === EXCLUSION_LIMIT) stdout(FULL_HISTORY);
    stdout('No requests sent and no files written.');
    return 0;
  } catch (error) {
    stderr(error.message);
    return 1;
  }
}

async function previewNext(dir) {
  await privateDir(dir);
  if (await privateJson(path.join(dir, 'pending.json'), true) !== undefined) throw new Error(PENDING);
  const input = await latestInput(dir);
  if (!input) throw new Error('Run your first approved watchlist export before using --next.');
  return input;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runCli(process.argv.slice(2));
}
