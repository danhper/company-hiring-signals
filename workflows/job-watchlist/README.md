# Track new job openings at a list of companies

Check which companies in a spreadsheet are hiring, then keep only the openings you haven’t reviewed. Start with the [free watchlist](https://hiring.signalbeam.dev/company-watchlist?source=github). Paste up to 100 company domains and download a CSV of open jobs, recent additions, board links and check dates. The browser checks a public directory locally. Missing domains have unknown counts. For an entire spreadsheet, [import all checked companies and look up your domains locally](https://hiring.signalbeam.dev/hiring-data?source=github#sheets).

To search one company by title with a read-only agent, connect `https://hiring.signalbeam.dev/mcp` over Streamable HTTP and call `get_company_hiring` with `{"domain":"linear.app","title":"engineer"}`. No account or payment is required. This lookup counts title substrings. The paid export below uses whole title words or phrases, so `engineer` can count fewer jobs.

## Optional paid export

SignalBeam publishes the [Apify jobs Actor](https://apify.com/danhper/ats-remote-jobs-engine). Use it when you need individual job links, per-company limits and an exclusion list across checks. An Apify account is required for the examples below. At $0.002 per job, three results cost at most **$0.006 in job charges**. Verify current pricing and platform costs first.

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

Run `node --test workflows/job-watchlist/example.test.mjs` from the repository root to check the examples offline. It reads local files only.

[Report an issue with the guide](mailto:contact@signalbeam.dev)
