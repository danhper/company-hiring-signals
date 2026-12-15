# Company hiring counts and website profiles for n8n and Clay

Count open roles by title, check the date of the board snapshot and see up to three matching job links. The n8n starter uses the hiring index only. Website profiles are optional and require permission.

[Open the indexed example](https://apify.com/danhper/domain-lead-intelligence/examples/hiring-by-domain) · [Get the n8n workflow](company-research.n8n.json) · [Inspect past profile results](sample-profiles.json)

**The starter costs up to $0.006 for two domains.** SignalBeam’s [paid Apify Actor](https://apify.com/danhper/domain-lead-intelligence/pricing) charges $0.003 per verified count, including zero openings or zero matches. Unknown counts are free in this mode. Check your Clay or n8n plan for separate costs.

## Check hiring by domain

Use this input in the [Apify example](https://apify.com/danhper/domain-lead-intelligence/examples/hiring-by-domain) or keep it in n8n’s **Company input**. With both flags enabled, the Actor checks a shared snapshot without visiting employer websites or checking their mail DNS. Apify receives the domain list and title terms.

```json
{
  "domains": ["stripe.com", "linear.app"],
  "hiringOnly": true,
  "hiringIndexOnly": true,
  "hiringTitleKeywords": ["engineer"]
}
```

Use up to 25 phrases of 100 characters each. Any case-insensitive substring counts, so `engineer` also matches `Engineering`. Use an empty list for all titles. Keep `hiringIndexOnly` enabled on Apify to prevent a live careers-page lookup outside the index.

## Try it offline

Run this in the downloaded folder with Node.js 22 or newer. No installs, credentials, network access or spending.

```sh
node smoke.test.mjs
```

The test runs the workflow’s JavaScript against simulated index results, recorded website profiles and error cases. It does not start n8n or Clay.

**Historical website profiles from 14 December 2026.** These [saved rows](sample-profiles.json) show `engineer` matches from a past profile run. Today’s counts and coverage can differ. The index-only starter excludes the linked-board example.

| Company | Open roles | Matching titles | New matches in 7 days | Source |
| --- | ---: | ---: | ---: | --- |
| Stripe | 731 | 166 | 0 | [Indexed board](https://job-boards.greenhouse.io/stripe) |
| Linear | 31 | 7 | 0 | [Indexed board](https://jobs.ashbyhq.com/linear) |
| Apify | 14 | 9 | Unknown | [Employer’s jobs page](https://apify.com/jobs) |

## Run once in n8n

1. [Download the workflow](company-research.n8n.json). In n8n 2.5 or newer, open the canvas menu and [import the JSON file](https://docs.n8n.io/workflows/export-import/).
2. In **Company input**, keep the starter or replace the domains with 1–10 public domains or homepage URLs. The template strips paths and a leading `www.` and removes duplicates. A plain `domains` list or single `companyUrl` defaults to index-only counts in this template.
3. On **Preview cost**, click **Execute step**. Check `requestedDomains`, `billingRule`, `estimatedMaxUsd` and `maxTotalChargeUsd` before the paid step.
4. In **Research companies**, select **Generic Credential Type → Header Auth**. Create an [n8n credential](https://docs.n8n.io/integrations/builtin/credentials/httprequest/) with **Name** set to `Authorization` and **Value** set to `Bearer YOUR_TOKEN`. Replace `YOUR_TOKEN` with your [Apify token](https://console.apify.com/settings/integrations). Keep it in the credential only.
5. Click **Execute workflow** once. Open **Review company evidence** for one row per unique domain in input order. There is no schedule, webhook, message step or automatic retry.

One [Apify request](https://docs.apify.com/api/v2/actor-run-sync-get-dataset-items-post) covers the batch. The n8n template rounds the spending cap up to a whole cent. The cap is a ceiling. Charges depend on actual results.

| Unique companies | Estimated maximum at $0.003 each | Run cap |
| ---: | ---: | ---: |
| 1 | $0.003 | $0.01 |
| 2 | $0.006 | $0.01 |
| 3 | $0.009 | $0.01 |
| 5 | $0.015 | $0.02 |
| 10 | $0.030 | $0.03 |

## Optional website profiles

For technology and mail DNS evidence, use only websites you have permission to check automatically. Respect the site’s terms. To try a purpose-built test site, replace the **entire** n8n input with this JSON. This mode visits the site and charges **$0.003 per usable profile even when hiring coverage is unknown**.

```json
{
  "companyUrl": "https://web-scraping.dev",
  "companyResearch": true,
  "requireHiringEvidence": false
}
```

For a batch, replace `companyUrl` with a `domains` list. Keep `companyResearch` enabled. To pay only for a usable profile with a verified count, set `requireHiringEvidence` to `true`. This is the n8n profile default if omitted. With this setting the Actor can follow an employer’s careers link to Greenhouse, Lever or Ashby when the index has no current count. A verified zero is billable.

## Enrich a row in Clay

The [Clay integration](https://university.clay.com/docs/apify-integration-overview) starts a separate run per row. The n8n cap applies only to the template. To reuse an n8n run, import its **Company research** CSV from [Apify runs](https://console.apify.com/actors/runs).

1. Start with one row and a **Website** column. Select **Add enrichment → Run Apify Actor** and connect your Apify account.
2. Select `danhper/domain-lead-intelligence`. If missing, open the [Actor](https://apify.com/danhper/domain-lead-intelligence) in Apify and select **Create Task** to add it to your library.
3. For counts, paste the [indexed input](#check-hiring-by-domain) into **Input Data**. Replace both domain strings with one **Website** column token inside the array. Keep both hiring flags enabled.
4. For a website profile instead, use the [profile input](#optional-website-profiles) with `https://web-scraping.dev`. For authorized sites replace the quoted URL, including its quotes, with the unquoted **Website** token.
5. Disable **Auto-update** before saving. Run one row manually. Map `status`, `hiringStatus`, `matchingJobs`, `matchingAdded7d`, `jobUrl1`, `hiringCheckedAt` and `sourceUrl` into columns. Profiles can also include `techNames` and `mailProvider`.

## Interpret the result

- Count matches only when `status` is `ok` and `hiringStatus` is `matched` or `linked`. Check `hiringSourceUrls` for board links. Only the optional profile workflow can return `linked`, with `hiringLinkSourceUrl` as evidence and blank growth fields.
- In n8n, `no_match` means roles exist outside the filter. `no_openings` means the board was empty. `not_indexed`, `coverage_error` and `unresolved_board` leave counts blank. A general website profile can still be billable with `not_indexed`.
- `matchingAdded7d` counts open matches first observed in the last seven days, excluding initial inventory. First seen can be later than publication.
- For n8n errors, inspect `review` and `nextStep`. Check the Apify dataset before retrying a timeout. A new run can incur another charge.

Keep credentials, company lists and saved results private. For help, contact [contact@signalbeam.dev](mailto:contact@signalbeam.dev).
