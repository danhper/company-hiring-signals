# Check a list of companies for SDR openings

[Download the Excel workbook](https://raw.githubusercontent.com/danhper/company-hiring-signals/main/workflows/sdr-hiring/signalbeam-sdr-hiring-lookup.xlsx) · [Latest employer CSV](https://hiring.signalbeam.dev/sdr-hiring.csv?source=github) · [Check up to 500 companies in a browser](https://hiring.signalbeam.dev/companies-hiring-sdrs?source=github)

## Try it with 100 company domains

1. Open a local copy of the workbook. The **Lookup** tab includes six examples from 14 December 2026. At that check, Airwallex had 20 matching postings, Airbnb had zero and `signalbeam.dev` was outside coverage.
2. Clear the example domains in **B12:B111**. Paste your own domains as values in **B12**, one per row. Use `amplitude.com` without a URL path. Leave the formulas to the right in place.
3. Read **Snapshot result**, **SDR jobs** and **Checked (UTC)**. **Hiring** includes an example role. **Checked zero** means a complete board check found no matches. **Unknown** means the domain was absent from this snapshot. Follow the source link to confirm the current posting.

The workbook contains formulas and a static dataset. It has no macros or automatic data connections. A local copy can match a list offline. Opening a link or downloading a refresh contacts the linked site.

## Refresh the snapshot

1. Download the [current CSV](https://hiring.signalbeam.dev/sdr-hiring.csv?source=github) and open it separately. Check that there are 11 columns from `domain` to `boardUrl`.
2. In the workbook’s **Source** tab select **B14:L2013** and choose **Clear Contents**. This removes old employers even when the next file is shorter. Leave the header and the formula column to the right intact.
3. Copy the 11 data columns without the header, up to 2,000 rows. Paste **values** into **B14**. On **Lookup**, check the covered-domain count and the new timestamps. A duplicate or incomplete source row needs attention before you use its result.

For Google Sheets, use the [CSV import and lookup formulas](https://hiring.signalbeam.dev/companies-hiring-sdrs?source=github#sheets).

The initial workbook includes 366 employers, 90 with at least one matching posting. Titles must contain “sales development representative” or “sales development rep” as whole words, including plurals. This omits acronym-only listings. Searches exclude manager, director, head, VP, intern and internship in the title, employer, department or skills. “Added in 7d” counts matches first observed after the initial board check, within seven days, and still listed. Coverage may be shorter than seven days.

## Export individual jobs on Apify

SignalBeam publishes the optional [SDR search](https://apify.com/danhper/ats-remote-jobs-engine/examples/companies-hiring-sdrs). Review the four example domains and keep `maxJobs` at 5 for the first run. At $0.002 per delivered job, this costs at most **$0.01 in job charges**. Check current pricing and any platform costs before starting. Apify receives the domains you submit.

To reuse the same input, set [a watchlist name](../job-watchlist/#use-the-same-input-on-apify) on the first run. In an owner test on 14 December 2026, Amplitude returned one role, Attio two, Chime one and Linear zero. An extra unlisted test domain had blank counts. Repeating the search skipped all four delivered jobs and generated zero new job charges. Counts can change between runs.

Download the job CSV and company status CSV under **Output**. Use `domain` to match jobs back to your list. The export caps how many jobs you receive. The free company counts can be higher.
