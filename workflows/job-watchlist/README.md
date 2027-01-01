# Review jobs on employer sites you manage

Use the [SignalBeam jobs Actor](https://apify.com/danhper/ats-remote-jobs-engine) to check an employer’s website and its linked Greenhouse, Lever or Ashby board. SignalBeam publishes the Actor and can earn revenue from its use. Only include websites and boards you have permission to check.

The shared hiring index is paused. An old indexed search can’t start a new run. You can still recover a previously started run with `--resume`. For a list of employer careers pages, [match domains for free](https://hiring.signalbeam.dev/). A link alone says nothing about vacancies.

## Try the example

Run this command from the repository root with Node.js 22 or newer. It previews the settings without contacting a site or writing local state.

```sh
node workflows/job-watchlist/repeat-watchlist.mjs --demo
```

The [Apify input](call-actor.json) uses fictional `careers.example` data. In the Apify console, use just its `input` object. The demo returns two synthetic engineering jobs with no job-result fee. Platform usage can still count against an Apify allowance.

## Prepare a live check

1. Save the `input` object in a private file named `sites.json`. Replace `careers.example` with one to ten unique bare domains. Avoid parent and subdomain pairs.
2. Confirm that you have permission for every site and linked board before setting `authorizedSources` to `true`. Keep `searchIndex` false. The local script accepts title phrases, job ID exclusions and two result limits.
3. Preview your file. For a paid start, keep `APIFY_TOKEN` in your own secret store. Each delivered job costs $0.002. With the example limits, two jobs cost $0.004 in result fees. Apify’s minimum event spending cap is $0.01.

```sh
node workflows/job-watchlist/repeat-watchlist.mjs sites.json
node workflows/job-watchlist/repeat-watchlist.mjs sites.json --live --max-charge-usd 0.01
```

You can use a private folder with `--state DIR` on macOS, Linux or WSL. The default is `.signalbeam-watchlist`. Keep it out of version control. You send input to Apify only when you start a live run. Each run needs a fresh decision about access and cost.

## Read results and repeat safely

Inspect `RUN_SUMMARY.json`, `JOBS.json` and `JOBS.csv` under the run’s folder. A complete board check with zero eligible jobs differs from an unavailable board. Leave unknown results blank. Items with `incomplete`, `hasMoreMatches` or `chargeLimitReached` warrant review. Each posting ID is checked against the domain list, caps and earlier exclusions.

Use `--next` to preview a repeat in the same folder. Only use `--next --live --max-charge-usd 0.01` if you still have permission and want a new paid run. The preview stops while a run is pending. Use a different state folder for new filters or employer lists.

The Actor keeps the latest 10,000 distinct job IDs. When the list fills, check the saved `RUN_SUMMARY.json` and any `EXPIRED_JOB_IDS.json`. An older ID that drops off the list can cost money again. To accept that risk for one repeat, add `--accept-repeat-risk` to the paid `--next` command above. The flag expires after that command. Reusing the original input or a fixed schedule skips the updated exclusions.

The script compares the website export with the Actor’s job event count and checks [Apify’s event counts](https://docs.apify.com/api/v2/actor-run-get) when available. If they disagree, the previous exclusions stay in place. Review the run in Apify and use `--resume` to retrieve it again. An event count alone does not show what you paid.

The script records a checkpoint before sending a paid start. If the command stops, use `--resume` to retrieve that run. If the start response was lost, find the existing run in Apify and use `--resume --run-id RUN_ID`. Recovery never starts another run. Check Apify before retrying anything that may have incurred a charge.

If a power loss leaves a `lock` file, first confirm the recorded process has stopped and no other command is using this state folder. Only then remove the `lock` file. Keep `pending.json` and all saved runs. If there’s a pending run, use `--resume` before starting anything else.

## Preview with Apify MCP

Use [Apify MCP](https://mcp.apify.com/?tools=call-actor,get-dataset-items,get-key-value-store-record,get-actor-run) with your own authenticated account. Review the input and spending cap. Pass this object to `call-actor`.

```json
{
  "actor": "danhper/ats-remote-jobs-engine",
  "input": {
    "searchIndex": false,
    "authorizedSources": false,
    "companyBoards": [],
    "liveCompanyDomains": [
      "careers.example"
    ],
    "titleKeywords": [
      "engineer"
    ],
    "maxJobsPerCompany": 2,
    "maxJobs": 2
  },
  "waitSecs": 35,
  "callOptions": {
    "memory": 512,
    "timeout": 100,
    "maxTotalChargeUsd": 0.01
  }
}
```

With the returned run ID, read `RUN_SUMMARY` using `get-key-value-store-record`, then the two dataset rows with `get-dataset-items`. Inspect `NEXT_INPUT` separately. Never turn a demo into a paid request automatically.

```json
{"runId":"RUN_ID","recordKey":"RUN_SUMMARY"}
```

```json
{"runId":"RUN_ID","limit":2,"fields":"domain,id,title,url"}
```

```json
{"runId":"RUN_ID","recordKey":"NEXT_INPUT"}
```
