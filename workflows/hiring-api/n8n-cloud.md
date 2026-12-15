# Check Newly Observed Job Openings in n8n Cloud

Check up to five recent remote roles, confirm the original posting and download the rows as CSV. The public API at `https://hiring.signalbeam.dev` needs no account or API key. Use an existing n8n workspace or run the two commands in a terminal.

## Find recent openings

Copy this `curl` command to inspect newly observed remote openings from the last 7 days.

```sh
curl -H 'Accept: application/json' 'https://hiring.signalbeam.dev/api/jobs?newWithinDays=7&remoteOnly=true&limit=5'
```

Follow the [official n8n HTTP Request Import cURL steps](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest#import-curl-command) for one manual run.

1. Add an **HTTP Request** node (version 3 or newer) to a canvas and stay on the **Parameters** tab.
2. Select **Import cURL** to open the **Import cURL command** modal.
3. Paste the `curl` command above into the text box and select **Import** (this replaces any existing fields in that node).
4. Select **Execute step** to run one manual check and inspect the JSON output.

Look for `jobs[]`. Each row includes an employer `domain`, a job `title` and an original `url`. Open that link to confirm the job is still available. Check `remoteScope` for country restrictions. A remote job can still be limited to one country.

The seven days refer to when SignalBeam first observed an opening after the initial board check. Initial inventory is excluded. `publishedAt` comes from the employer and can be older or missing. Only current jobs from covered Greenhouse, Lever and Ashby boards checked within the past 24 hours appear.

## Verify an employer

Import the second command into a fresh HTTP Request node to check Linear for engineering roles. To check a company from the first result, replace `linear.app` with its public domain. Change or remove `title=engineer` as needed.

```sh
curl -H 'Accept: application/json' 'https://hiring.signalbeam.dev/api/company?domain=linear.app&title=engineer'
```

The employer check covers all open jobs on the reviewed board. It does not inherit the remote or seven-day filters.

| Result | How to read it |
| --- | --- |
| `matched` | Check `checkedAt`, `openJobs` and `matchingJobs`. A zero count is meaningful here. Open `boardUrl` or one of up to three `examples[].url` links. |
| `not_indexed` | Try `example.invalid` as the domain to see this case. Counts are `null`. Check the employer’s careers page. |
| `unavailable` | No current complete check is available. Counts are `null`. Check again later. |

## Save the results

[Download the same seven-day search as CSV](https://hiring.signalbeam.dev/jobs.csv?newWithinDays=7&remoteOnly=true&limit=5) and open it in Excel or import it into Google Sheets. The live results can change between requests. Keep the original `url` so you can spot duplicate postings on a later check. CSV supports up to 50 rows and the JSON job search supports up to 100.

Only send public search terms and employer domains to these endpoints. For a private list, [compare up to 5,000 domains in your browser](https://hiring.signalbeam.dev/company-watchlist?source=github) before you decide to export.

For a larger batch with per-company limits, [try the optional paid Apify example](https://apify.com/danhper/ats-remote-jobs-engine/examples/jobs-by-company-domain). An Apify account is required. The starter requests up to two results per company and six in total, at $0.002 each ($0.012 for all six). Review your spending cap and any platform charges before running it.
