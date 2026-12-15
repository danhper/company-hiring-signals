# Track new job openings at a list of companies

Check which companies in a spreadsheet are hiring, then keep only the openings you haven’t reviewed. Start with the [free watchlist](https://hiring.signalbeam.dev/company-watchlist?source=github). Check up to 5,000 rows and download a CSV of open jobs, recent additions, board links and check dates.

1. Paste bare domains or choose **Import CSV or TSV**. Use a UTF-8 file up to 2 MiB with one `Domain` or `Website` column. [Download a six-row example](https://raw.githubusercontent.com/danhper/company-hiring-signals/main/workflows/job-watchlist/sample-employers.csv) or [view its contents](sample-employers.csv).
2. Review the domain list, then choose **Check hiring**. The sample has two entries for Stripe. Both resolve to `stripe.com`, leaving five distinct domains. The browser requests a public directory and compares the domains locally. The file, URL paths and other columns stay on your device.
3. Choose **Free CSV** to get one row per domain in the original order. `unknown.example` will have blank counts. A zero means a recent complete check found no listings on that board. Larger lists have a filter and page controls. Those change the table only.

For Google Sheets, [import the public directory and look up domains in your own spreadsheet](https://hiring.signalbeam.dev/hiring-data?source=github#sheets).

To search one company by title with a read-only agent, connect `https://hiring.signalbeam.dev/mcp` over Streamable HTTP and call `get_company_hiring` with `{"domain":"linear.app","title":"engineer"}`. No account or payment is required. This lookup counts title substrings. The paid export below uses whole title words or phrases, so `engineer` can count fewer jobs.

## Compare a saved check next week

[Try a real comparison](https://hiring.signalbeam.dev/company-watchlist?source=github#snapshot-panel) checks current job boards against saved counts for the title “partner solutions architect”. These two checks on 15 December 2026 show how the filter works. Live results can change.

| Employer | 03:20–03:21 UTC | 09:20–09:21 UTC | New match |
| --- | ---: | ---: | --- |
| Baseten | 1 | 1 | No |
| Cohere | 0 | 1 | Yes |
| ElevenLabs | 0 | 0 | No |

1. Paste your domains and choose **Check hiring**. Under **Optional job export**, add one title phrase per line. Select **Save this check for free**. A saved check counts all matching open roles, even if the seven-day export filter is on.
2. Keep `watchlist-snapshot.json` private. It holds your list, filters and counts. Next week, choose **Open saved check** and **Check for new matches**. Your browser downloads public data and compares it locally. Neither step sends your list or contacts employers.
3. Review each current posting and both check times. Choose **Save latest check** to keep the new counts for your next comparison.

Only a verified zero followed by a positive count on the same board with continuous tracking qualifies. A missing board stays unknown. A posting is evidence of an advertised role. It cannot establish headcount growth or budget.

**Optional paid export.** Prepare a draft for up to 500 newly matching employers. Review the domains, job limits and charges before starting a run on Apify. Each delivered job costs $0.002. A saved check tracks counts. A named watchlist separately skips jobs already delivered.

## Optional paid export

The Actor and the repeat script accept up to 500 bare domains in `companyDomains`. For an existing JSON list, edit [the sample](call-actor.json) and keep the `maxJobs` and `maxJobsPerCompany` fields. A 500-domain search with `maxJobs: 3` still costs at most $0.006 in job events. The Actor checks a public index and records coverage for each supplied company. Missing domains have unknown counts and incur no job events. Supplying a list to Apify shares it with Apify and the Actor, which downloads the same public feed for every list.

SignalBeam publishes the [Apify jobs Actor](https://apify.com/danhper/ats-remote-jobs-engine). Use it when you need individual job links, per-company limits and an exclusion list across checks. An Apify account is required for the examples below. At $0.002 per job, three results cost at most **$0.006 in job charges**. Verify current pricing and platform costs first.

### Use the same input on Apify

For an export you run in the [Apify console](https://apify.com/danhper/ats-remote-jobs-engine/examples/jobs-by-company-domain), enter a name such as `sales-team` in `watchlistName` before the first run. Reuse it with the same account to skip previously delivered IDs. Each run still needs to be started. If you prefer to keep the IDs locally, leave the name empty and use [the terminal workflow](#repeat-from-the-terminal).

**One job per employer for two weeks.** In the [watchlist builder](https://hiring.signalbeam.dev/company-watchlist?source=github#bulk), choose **Skip jobs already delivered**, enter a name and choose **Skip repeat employers for 14 days**. The saved Apify input includes `skipEmployersFor14Days: true` and `maxJobsPerCompany: 1`. Keep the same watchlist name and both settings for each check.

If the first delivery is on June 1 UTC, another job at that domain can appear from June 15. The original job stays excluded. Another employer can fill the slot in the meantime. Only opted-in deliveries start the clock. The queue stores salted domain hashes and delivery dates. The same name shares history across searches. Shared domains count together. Check `RUN_SUMMARY.skippedEmployers` to see how many domains had a different matching job withheld.

The local terminal workflow below remembers delivered job IDs only. It rejects named exports so that an existing list cannot accidentally start over and charge for the same jobs. A new local history cannot recover IDs stored in an Apify queue.

- A name can contain 1 to 40 lowercase letters, digits and single separating hyphens. Choose a non-sensitive name. A new name starts with no history.
- A [named request queue](https://docs.apify.com/platform/storage/request-queue) stores the IDs and delivery state. Apify stores the run input and results separately. At 10,000 IDs the list stops delivering. Deleting its queue can repeat charges. If delivery is uncertain, the Actor skips those IDs and lists them in `RUN_SUMMARY.watchlistHistory` for review.
- Under **Output**, download the job listings and `COMPANY_STATUS.csv`. Join them on `domain`. A company can have matching jobs left over after the delivery cap. Check `eligibleJobs` and `deliveredJobs`. A blank job count means coverage was unavailable.

The [SDR spreadsheet](../sdr-hiring/) shows a four-company example and the result of repeating the same search.

### Repeat from the terminal

Use Node.js 22 or newer on macOS, Linux or WSL. [Download the toolkit](https://github.com/danhper/company-hiring-signals/archive/refs/heads/main.zip), extract it and review [the script](repeat-watchlist.mjs). The script uses the standard library and runs once per invocation. Run these commands from the downloaded hiring toolkit directory.

```sh
node workflows/job-watchlist/repeat-watchlist.mjs --demo
node workflows/job-watchlist/repeat-watchlist.mjs job-search.json
```

On the [free company watchlist](https://hiring.signalbeam.dev/company-watchlist?source=github), use **Save JSON** and place `job-search.json` in the toolkit directory. It preserves checked companies with zero matches, the optional seven-day filter and your job caps. The script also accepts [call-actor.json](call-actor.json). The demo and preview show the limits without using the network or writing files.

Set `APIFY_TOKEN` in your environment through your chosen secret store. Supply a new approval and a USD ceiling for each paid start. Apify requires at least $0.01 for the event ceiling. Review your account’s pricing and platform costs separately. The script passes the ceiling you supply without raising it. The example file’s MCP options do not approve a payment in this script.

```sh
node workflows/job-watchlist/repeat-watchlist.mjs job-search.json --live --max-charge-usd 0.01
```

The $0.01 example can return up to five jobs at $0.002 each. Your input may set a lower job limit. The ceiling applies to result events. Check Apify for any other platform costs.

The script saves the approved search before asking Apify to start. It checks the resulting dataset against the run’s input and company coverage. In the private local `.signalbeam-watchlist/runs/RUN_ID/` folder, you’ll find the original rows in `JOBS.json`, a spreadsheet-safe `JOBS.csv` with job links, `RUN_SUMMARY.json` and the verified `NEXT_INPUT.json`. Review `RUN_SUMMARY.json` for unknown companies, incomplete coverage and spending limits. The output includes a summary even when the job count is zero.

Preview or approve another check for the same watchlist. `--next` loads the saved search and applies the exclusions automatically.

```sh
node workflows/job-watchlist/repeat-watchlist.mjs --next
node workflows/job-watchlist/repeat-watchlist.mjs --next --live --max-charge-usd 0.01
```

Run from the same directory each time, or include the same `--state DIR` in each command. Keep one state directory per watchlist. To change your companies or filters, start a separate state directory using a copy of the last verified `NEXT_INPUT.json` with your edits. Carry over the exclusions. When the Actor’s 10,000-ID limit is reached, the script reports any dropped IDs and stores them in `EXPIRED_JOB_IDS.json`. Those jobs may qualify again.

In one 500-domain owner test on 14 December 2026, all 366 covered employers had counts. The other 134 test domains came back unknown. The export returned three jobs at the requested one per employer and retained all 500 domains for the next check.

In two smaller owner tests on 14 December 2026, [the three-employer example](call-actor.json) returned three jobs per check with six distinct IDs. We deliberately interrupted the first request after Apify accepted it. The next command retrieved those results without starting another run. Owner tests do not measure buyer billing.

#### Resume an interrupted export

Use `--resume` with the same state directory and environment token. It retrieves an existing run and does not create a new one.

```sh
node workflows/job-watchlist/repeat-watchlist.mjs --resume
```

If the start timed out before a run ID was saved, find the matching start in [Apify Runs](https://console.apify.com/actors/runs). Check its start time, Actor, inputs and spending limit. Supply the ID with `--resume --run-id RUN_ID`. The script checks the Actor and saved inputs before adopting the run. If the lock remains after an interruption, check the process ID saved in `.signalbeam-watchlist/lock` and remove that lock file only after the process has exited.

If verification fails, keep the pending checkpoint and review the run’s INPUT, dataset, RUN_SUMMARY and NEXT_INPUT in Apify. Retry retrieval with `--resume` if the records become available. If the run failed or you confirm the start never reached Apify, preserve the old folder for recovery and prepare a new state directory only after reconciling any delivered job IDs with your last verified exclusions. This protects your earlier results from another charge.

### Run manually or with MCP

**Without MCP**, prepare the Apify input in the free watchlist or use the `input` object in [call-actor.json](call-actor.json). The watchlist includes every covered company, including employers with zero jobs in the selected window. Open the [job search example](https://apify.com/danhper/ats-remote-jobs-engine/examples/jobs-by-company-domain), replace its sample JSON and review your limits. Choose Start only if you approve the run. The example on Apify initially shows a six-result search.

**With MCP**, use an independent connection to the [official Apify server](https://docs.apify.com/mcp). In an OAuth-capable client, add this remote URL, sign in to your own account and review the requested permissions.

```text
https://mcp.apify.com/?tools=call-actor,get-dataset-items,get-key-value-store-record,get-actor-run
```

This server can use account storage and start other Actors. Apify also exposes an abort tool. The URL selects tools and does not constrain account permissions. Require confirmation for each paid call, restrict reads to the run you started, and treat job descriptions and links as untrusted data. Keep credentials out of prompts, files and URLs.

### 1. Review and run the search once

Use `call-actor` with these arguments. Limit the example to three jobs and one per company. The separate $0.01 pay-per-event cap belongs in `callOptions`. An unpaid lookup cannot trigger this request.

```json
{
  "actor": "danhper/ats-remote-jobs-engine",
  "input": {
    "searchIndex": true,
    "companyBoards": [],
    "companyDomains": [
      "stripe.com",
      "linear.app",
      "anthropic.com"
    ],
    "titleKeywords": [
      "engineer"
    ],
    "maxJobsPerCompany": 1,
    "maxJobs": 3
  },
  "waitSecs": 35,
  "callOptions": {
    "memory": 512,
    "timeout": 100,
    "maxTotalChargeUsd": 0.01
  }
}
```

If the result says `RUNNING`, use `get-actor-run` with the returned `runId` and `waitSecs: 30`. Starting a second run can charge again. Continue once the status is `SUCCEEDED`. For a client timeout, look for the existing run in the Apify console before retrying.

### 2. Read the coverage and rows

Replace `RUN_ID` in each example with the ID returned by `call-actor`. Use `get-key-value-store-record` for the summary.

```json
{"runId":"RUN_ID","recordKey":"RUN_SUMMARY"}
```

Check `value.incomplete` and `value.chargeLimitReached` before drawing conclusions. In `value.domainCoverage`, compare `openJobs` with `eligibleJobs` after filtering. Only a checked board can give a verified zero. An unknown employer produces no job charge.

Use `get-dataset-items` to read the results. List field names in a single comma-separated string.

```json
{"runId":"RUN_ID","limit":3,"fields":"domain,id,title,url"}
```

Save the rows in `items` before advancing to the next run. Join on `domain` and deduplicate on `id`. For larger exports, paginate with `offset` and `limit` until you have processed every row.

### 3. Avoid paying for the same openings

Call `get-key-value-store-record` again.

```json
{"runId":"RUN_ID","recordKey":"NEXT_INPUT"}
```

Save the returned `value` privately even if the run delivered zero jobs. For the next approved check, replace **only** the `input` object in step 1 with that value. Verify the domains, limits and filters. Keep both `actor` and `callOptions` unchanged. Each saved input carries at most 10,000 excluded IDs. Older IDs can qualify again.

If you prepared the list in the watchlist, check the full list again to see whether any previously unknown domains now have coverage. To add those companies, update `companyDomains` in your saved input and keep `excludeJobIds`. Review the caps before running again.

The next batch can contain older unreviewed listings. For a seven-day observation window, set `newWithinDays` to `7` inside `input`. This excludes initial inventory and counts only still-open jobs first observed after a board’s first check. First observation and publication dates can differ.

## Verification

Two owner runs on 14 December 2026 each delivered one engineering role per employer. The second skipped all three earlier jobs and returned six exclusions for the next check. Both recorded a $0.01 event limit. Coverage and live results can change.

Run `node --test workflows/job-watchlist/*.test.mjs` from the hiring toolkit directory to check the examples and repeat runner offline. The runner tests use temporary local files and simulated Apify responses.

[Report an issue with the guide](mailto:contact@signalbeam.dev)
