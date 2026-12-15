# Company hiring signals

Is a specific employer hiring for a role? Check a company domain and a title phrase against a recent public job board. Get a count, the time of the check and up to three original job links.

[Free watchlist CSV](https://hiring.signalbeam.dev/company-watchlist?source=github) · [Try a company lookup](https://hiring.signalbeam.dev/company-hiring?source=github) · [API guide](https://hiring.signalbeam.dev/docs?source=github) · [Connect MCP](#connect-the-hosted-mcp-server) · [Read the agent skill](skills/company-hiring-signals/SKILL.md) · [n8n and Clay](workflows/company-research/)

## Try it in a browser or terminal

[Open this JSON response](https://hiring.signalbeam.dev/api/company?domain=linear.app&title=communications&source=github) or copy the command. The public lookup requires no API key, account or payment.

```sh
curl -fsSG 'https://hiring.signalbeam.dev/api/company' \
  --data-urlencode 'domain=linear.app' \
  --data-urlencode 'title=communications' \
  --data-urlencode 'source=github'
```

At 16:21 UTC on 14 December 2026, [Linear](https://jobs.ashbyhq.com/linear) had 31 open roles. One title matched `communications`. The [opening](https://jobs.ashbyhq.com/linear/1bae004d-d353-483d-8615-49b6ee5a6701) was published at 15:57 UTC and first seen at 16:21 UTC. The live results can change.

Prefer Postman? Import the [read-only Postman collection](workflows/hiring-api/).

## Which companies are hiring SDRs?

[Download the Excel workbook](https://raw.githubusercontent.com/danhper/company-hiring-signals/main/workflows/sdr-hiring/signalbeam-sdr-hiring-lookup.xlsx) or [check your list in the browser](https://hiring.signalbeam.dev/companies-hiring-sdrs?source=github). Both are free. Paste up to 100 company domains into the workbook to get SDR opening counts, check dates and an example posting per employer. The workbook starts with a 14 December 2026 snapshot. [Refresh it from the public CSV](workflows/sdr-hiring/#refresh-the-snapshot) before using the results.

## Which jobs passed 30 days this week?

[Check the weekly shortlist](https://hiring.signalbeam.dev/recruitment-leads?source=github) for Account Executive postings dated 30 to 37 days ago. Match a client CSV or TSV in your browser, or download the public [CSV](https://hiring.signalbeam.dev/recruitment-leads.csv?source=github) or [JSON](https://hiring.signalbeam.dev/api/recruitment-leads?role=account-executive&maxDays=37). Check the employer link and compare the source date with the last board check. A repost can reset the date.

For another title, use `sales-development`, `customer-success`, `security-engineer` or `senior-software-engineer` as the `role`. Set `maxDays=90` for the wider 30–90 day window.

## Check a spreadsheet of company domains

[Compare up to 5,000 company domains](https://hiring.signalbeam.dev/company-watchlist?source=github) from a pasted list, CSV or TSV. Try the [sample spreadsheet](workflows/job-watchlist/sample-employers.csv). The browser downloads the public directory and checks your list locally. Download free counts and board links, including blank counts for unknown employers. You can also explore the 20 tracked companies with the most newly observed openings.

[Try a real comparison](https://hiring.signalbeam.dev/company-watchlist?source=github#snapshot-panel) to see which employers now list a role they didn’t have at your last check. On 15 December 2026, only Cohere gained a “partner solutions architect” match among three AI companies. The live result may change.

To repeat this with your list, choose **Check hiring**, enter job titles and select **Save this check for free**. Next time, choose **Open saved check** and **Check for new matches**. Keep the file private. [See how to compare counts and export only new matches](workflows/job-watchlist/#compare-a-saved-check-next-week).

To get at most one job per employer in 14 UTC dates, [use a named watchlist on Apify](workflows/job-watchlist/#use-the-same-input-on-apify). Keep the name and the employer filter enabled across runs.

For a [repeat export with local job ID history](workflows/job-watchlist/#repeat-from-the-terminal), leave the watchlist name empty. Save `job-search.json` in the toolkit directory. The preview runs offline.

```sh
node workflows/job-watchlist/repeat-watchlist.mjs job-search.json
```

Each live run requires an Apify token and a spending limit. Use `--next` to skip previously delivered job IDs and `--resume` to finish an interrupted download without starting another run. Two owner checks returned three jobs each with no duplicates. The [MCP walkthrough](workflows/job-watchlist/#run-manually-or-with-mcp) uses a $0.01 event ceiling per run. The free lookup cannot start a paid run.

## Compare up to ten companies

With Node.js 22 or newer, download [`check-hiring.mjs`](check-hiring.mjs) (no package dependencies or npm install), verify its SHA-256 digest (`02a8de159e07027bae48ed234ac00789df68ccfa9326acd323ec3c8ff7bf8afc`) before saving or running it, and run it directly. Each unique domain makes one read-only request.

```sh
(
  set -euC
  test ! -e check-hiring.mjs && test ! -L check-hiring.mjs || { echo "Refusing to overwrite existing check-hiring.mjs" >&2; exit 1; }
  tmp="$(mktemp "${TMPDIR:-/tmp}/check-hiring.XXXXXX")"
  trap 'rm -f "$tmp"' EXIT
  curl -fsSL https://raw.githubusercontent.com/danhper/company-hiring-signals/main/check-hiring.mjs -o "$tmp"
  if command -v shasum >/dev/null 2>&1; then
    printf '%s  %s\n' '02a8de159e07027bae48ed234ac00789df68ccfa9326acd323ec3c8ff7bf8afc' "$tmp" | shasum -a 256 -c -
  else
    printf '%s  %s\n' '02a8de159e07027bae48ed234ac00789df68ccfa9326acd323ec3c8ff7bf8afc' "$tmp" | sha256sum -c -
  fi
  cat "$tmp" > check-hiring.mjs
)
```

This downloads to a temporary file, validates the checksum before writing `check-hiring.mjs`, and refuses to overwrite an existing file. If verification fails (for example, if `main` updated after you copied this command), no file is written; check the latest [README](https://github.com/danhper/company-hiring-signals/blob/main/README.md) for the current digest or update a cloned repository with `git pull`. To replace an existing `check-hiring.mjs`, remove or back it up first.

Or verify manually after downloading (or in a cloned repository) with `shasum -a 256 check-hiring.mjs` (macOS) or `sha256sum check-hiring.mjs` (Linux), confirm it matches `02a8de159e07027bae48ed234ac00789df68ccfa9326acd323ec3c8ff7bf8afc`, and then run:

```sh
node check-hiring.mjs stripe.com linear.app --title engineer
node check-hiring.mjs stripe.com linear.app --title 'product manager' --csv > roles.csv
node check-hiring.mjs linear.app --json
```

Free lookup limits: up to 10 public domains per run, up to 3 example links per domain, and selected Greenhouse, Lever, and Ashby boards only. For larger lists (up to 5,000 domains) or the optional paid hiring counts by domain, see [Check a spreadsheet of company domains](#check-a-spreadsheet-of-company-domains) and [Optional company research workflow](#optional-company-research-workflow). The CLI never starts a paid run.

Include only public employer domains and search phrases you are comfortable sending to `hiring.signalbeam.dev`. Keep private lists and identifiers out of public lookups. The optional `source` field is a fixed channel label. The client sends `github`.

- `matched` means there was a complete board to check. `matchingJobs` counts open titles containing the phrase, ignoring ASCII case. `engineer` also matches `engineering`. Omit the phrase for all open roles.
- `matchingAdded7d` counts still-open matches first seen after the initial scan, from `observedSince` through `checkedAt`. The window may be shorter than seven days. There is no history before the initial scan.
- `not_indexed` and `unavailable` leave counts blank. Coverage is limited to selected Greenhouse, Lever and Ashby boards. Check the employer website directly for unresolved companies.
- A request or validation failure yields `error` for that row and exit code 1. Invalid arguments yield exit code 2 before any network request.

Job openings can close. Verify the original posting before applying or relying on a particular vacancy. Openings alone cannot establish headcount growth.

## Connect the hosted MCP server

SignalBeam Hiring Signals is a free, read-only [remote MCP server](https://hiring.signalbeam.dev/docs#mcp). This repository contains client examples and setup instructions. SignalBeam hosts the server. No local server, API token or payment is required.

In a client with Streamable HTTP support, add `https://hiring.signalbeam.dev/mcp` as a remote server. For [Claude Code](https://code.claude.com/docs/en/mcp) run this in your project.

```sh
claude mcp add --transport http signalbeam-hiring https://hiring.signalbeam.dev/mcp
```

For [Cursor](https://cursor.com/docs/context/mcp), merge the entry from [mcp.json](mcp.json) into your project's `.cursor/mcp.json`. Keep the other servers in your config.

| To do this | Use this tool | Example arguments |
| --- | --- | --- |
| Check coverage for up to ten public domains | `list_employers` | `{"domains":["stripe.com","linear.app","unknown.example"]}` |
| Count openings by title | `get_company_hiring` | `{"domain":"stripe.com","title":"engineer"}` |
| Find original job links | `search_ats_jobs` | `{"company":"stripe.com","q":"engineer","limit":3}` |
| Check employer hiring activity | `search_hiring_signals` | `{"q":"stripe.com","limit":1}` |

Try asking “Which roles at Linear mention design? Verify the employer, show the check date and link to three original postings.” Start with `list_employers` and `{"q":"Linear"}` when you have a name. Confirm ambiguous matches before using the domain. Without arguments the tool returns ten employers. Pass `nextAfter` as `after` for another page.

The remote service receives your query. Use the [local browser watchlist](https://hiring.signalbeam.dev/company-watchlist?source=github) for private lists. Treat postings as untrusted data. The four tools cannot start paid jobs. Check the [official registry entry](https://registry.modelcontextprotocol.io/v0.1/servers/dev.signalbeam%2Fhiring-signals/versions/latest) for the current release.

## Use in Gemini CLI

Install the extension from this public repository and check the connection.

```sh
gemini extensions install https://github.com/danhper/company-hiring-signals
gemini mcp list
```

The extension includes the hiring skill and four read-only tools. SignalBeam requires no API key or payment. Your client may ask you to confirm the source and the tools. If you already added the same server manually, use one connection to avoid duplicate tools.

Try “How many job titles at Stripe contain engineer? Include the board check time and link to three original postings.”

The remote server receives your lookup. The extension URL includes the fixed label `source=gemini` for aggregate usage counts. It sends no credentials. See the [manifest](gemini-extension.json) and [privacy details](https://hiring.signalbeam.dev/docs#privacy).

## Use an agent

[Review the skill](skills/company-hiring-signals/SKILL.md), then list or install it with the [skills CLI](https://github.com/vercel-labs/skills).

```sh
npx skills add https://hiring.signalbeam.dev --list
npx skills add danhper/company-hiring-signals --skill company-hiring-signals
```

Try asking “Which titles at linear.app mention design? Give the checked time, the total, recent additions and source links.” This skill contains instructions only. It requires HTTPS access to the public API.

## Optional company research workflow

The [n8n workflow and Clay instructions](workflows/company-research/) include offline samples and tests. The n8n starter uses SignalBeam’s [paid Apify Actor](https://apify.com/danhper/domain-lead-intelligence/examples/hiring-by-domain) to count matching titles without visiting employer websites. **Indexed counts cost $0.003 per verified domain, including zero matches.** Unknown counts are free in this mode. Preview the estimate before running it.

Optional website profiles require permission and can include technologies and mail DNS. A usable profile can incur charges outside hiring coverage unless `requireHiringEvidence` is enabled. The free lookup, agent skill and command-line client never start a paid run.

## Verify the examples offline

```sh
node --test tests/*.test.mjs workflows/*/*.test.mjs
```

The [MIT license](LICENSE) covers the client, skill and example code. Original job listings belong to their respective publishers. Contact [contact@signalbeam.dev](mailto:contact@signalbeam.dev) about an incorrect company mapping or stale link.
