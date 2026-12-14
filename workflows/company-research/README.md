# Company research by URL for n8n and Clay

Find companies hiring for a role. See posting links, board dates, website technologies and email DNS in one row.

[Open the hiring-only example](https://apify.com/danhper/domain-lead-intelligence/examples/hiring-by-domain) · [View the Actor](https://apify.com/danhper/domain-lead-intelligence) · [Get the n8n workflow](company-research.n8n.json) · [Inspect sample rows](sample-profiles.json)

**By default this workflow pays $0.003 per profile with a checked job count.** A verified zero is a result. Unknown counts are free. Signalbeam publishes the [paid Actor](https://apify.com/danhper/domain-lead-intelligence/pricing). Check your Clay or n8n plan for separate costs.

## For a job count without a company profile

Use the [hiring-only example](https://apify.com/danhper/domain-lead-intelligence/examples/hiring-by-domain) directly on Apify. It checks a fixed board snapshot first. For a domain outside current coverage, it can follow a public careers link on the employer’s website. This skips email DNS and technology enrichment.

```json
{
  "domains": ["linear.app", "apify.com"],
  "hiringOnly": true,
  "hiringTitleKeywords": ["engineer"]
}
```

At $0.003 per verified count, the two companies cost up to $0.006 in result charges. A checked zero is a result. An unknown count returns a diagnostic without an enrichment event. For the full website profile use the n8n and Clay examples below. Their `requireHiringEvidence` option requires both a usable profile and a verified count.

## Try it offline

Run this in the downloaded folder with Node.js 22 or newer. No installs, credentials, network access or spending.

```sh
node smoke.test.mjs
```

The test runs the template's embedded JavaScript with selected fields from a live three-company API response for `engineer` on 14 December 2026. It also simulates missing and failed responses. It does not start n8n or Clay.

| Company | Open roles | Matching titles | New matches in 7 days | Source |
| --- | ---: | ---: | ---: | --- |
| Stripe | 731 | 166 | 0 | [Indexed board](https://job-boards.greenhouse.io/stripe) |
| Linear | 31 | 7 | 0 | [Indexed board](https://jobs.ashbyhq.com/linear) |
| Apify | 14 | 9 | Unknown | [Employer’s jobs page](https://apify.com/jobs) |

An indexed board has an observation history. For a company outside the index, the Actor can follow one careers link to a public Greenhouse, Lever or Ashby board. These `linked` rows have current counts and blank growth fields. Check `hiringLinkSourceUrl` and `hiringSourceUrls` for evidence. Custom sites, ambiguous employers and incomplete boards can remain unresolved.

## Run once in n8n

1. [Download the workflow](company-research.n8n.json). In n8n 2.5 or newer, open the canvas menu and [import the JSON file](https://docs.n8n.io/workflows/export-import/).
2. In **Company input**, keep the Stripe URL or replace the whole JSON with the batch below. Use 1–10 public sites you have permission to research. Paths and leading `www.` are ignored.
3. On **Preview cost**, click **Execute step**. Check `requestedDomains`, `billingRule`, `estimatedMaxUsd` and `maxTotalChargeUsd` before the paid step.
4. In **Research companies**, select **Generic Credential Type → Header Auth**. Create an [n8n credential](https://docs.n8n.io/integrations/builtin/credentials/httprequest/) with **Name** set to `Authorization` and **Value** set to `Bearer YOUR_TOKEN`. Replace `YOUR_TOKEN` with your [Apify token](https://console.apify.com/settings/integrations). Keep it in the credential only.
5. Click **Execute workflow** once. Open **Review company evidence** for one row per unique domain in input order. There is no schedule, webhook, message step or automatic retry.

```json
{
  "domains": ["stripe.com", "linear.app", "apify.com"],
  "requireHiringEvidence": true,
  "hiringTitleKeywords": ["engineer"]
}
```

One [Apify request](https://docs.apify.com/api/v2/actor-run-sync-get-dataset-items-post) covers the batch. The template adds `companyResearch: true` for a batch and rounds the spending cap up to a cent. If you omit `requireHiringEvidence` in n8n, the template sets it to true. To buy general website profiles even with unknown hiring coverage, explicitly set it to false. When using the Actor directly, set it to true for the checked-board price rule.

| Unique companies | Estimated maximum at $0.003 each | Run cap |
| ---: | ---: | ---: |
| 1 | $0.003 | $0.01 |
| 3 | $0.009 | $0.01 |
| 5 | $0.015 | $0.02 |
| 10 | $0.030 | $0.03 |

## Enrich a row in Clay

The [Clay integration](https://university.clay.com/docs/apify-integration-overview) starts a separate run per row. The n8n cap applies only to the template. To reuse an n8n run, import its **Company research** CSV from [Apify runs](https://console.apify.com/actors/runs).

1. Start with a one-row table and a **Website** column. Select **Add enrichment → Run Apify Actor** and connect your Apify account.
2. Select `danhper/domain-lead-intelligence`. If it is missing from the picker, open the [Actor](https://apify.com/danhper/domain-lead-intelligence) in Apify and select **Create Task** to add it to your library.
3. Paste this JSON into **Input Data**. Replace `"https://stripe.com"`, including its quotes, with the **Website** column token. Keep `"companyUrl"` quoted and the token unquoted.
4. Disable **Auto-update** before saving. Run one row manually. Open the result cell and map `status`, `hiringStatus`, `hiringVerification`, `hiringLinkSourceUrl`, `matchingJobs`, `matchingAdded7d`, `jobUrl1`, `hiringCheckedAt` and `sourceUrl` into columns.

```json
{
  "companyUrl": "https://stripe.com",
  "requireHiringEvidence": true,
  "hiringTitleKeywords": ["engineer"]
}
```

## Interpret the result

- Count matches only when `status` is `ok` and `hiringStatus` is `matched` or `linked`. Each title can match any keyword, ignoring case. Empty keywords include all roles.
- `no_match` means roles exist outside the filter. `no_openings` means the board was empty. `unresolved_board` means the check could not verify a count. General research can return `not_indexed` with a paid profile. Both leave counts blank.
- `matchingAdded7d` counts open matches first observed in the last seven days, excluding initial inventory. First seen can be later than publication.
- For errors, inspect `review` and `nextStep`. Check the Apify dataset before retrying a timeout. A new run can incur another charge.

Keep credentials, company lists and saved results private. For help, contact [contact@signalbeam.dev](mailto:contact@signalbeam.dev).
