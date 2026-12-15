# Try the SignalBeam Hiring API in Postman

Import [signalbeam-hiring-api.postman_collection.json](signalbeam-hiring-api.postman_collection.json) into Postman for a free, read-only walkthrough of `https://hiring.signalbeam.dev`. No API key, account, scripts, or payment is required. You can also [try the equivalent queries in your browser](https://hiring.signalbeam.dev/docs) or [run a manual check in n8n Cloud](n8n-cloud.md).

## Quick start

1. In Postman, choose **Import** and paste this collection URL, or select the local `signalbeam-hiring-api.postman_collection.json` file.

```text
https://raw.githubusercontent.com/danhper/company-hiring-signals/main/workflows/hiring-api/signalbeam-hiring-api.postman_collection.json
```

2. Open **1. Check Company Hiring (First Call)** and click **Send** to see Linear's open engineering roles, 7-day additions, and up to three original posting links.
3. Change `domain` or `title` to any public employer domain (such as `stripe.com`) and keep private lists or identifiers out of public lookups.

## Included requests

| Request | Outcome | Endpoint |
| --- | --- | --- |
| **1. Check Company Hiring (First Call)** | Account research and title counts in one call | `GET /api/company?domain=linear.app&title=engineer` |
| **2. Search Matching Roles & Salary** | Remote roles with an estimated annual USD salary floor | `GET /api/jobs?q=engineer&remoteOnly=true&minSalaryUsd=150000&limit=5` |
| **3. Find Newly Observed Hiring Changes (7d)** | Newly observed open roles in the last 7 days | `GET /api/jobs?newWithinDays=7&remoteOnly=true&limit=5` |
| **4. Research Accounts by Tech & Department** | Employers mentioning Snowflake with Data openings | `GET /api/signals?tech=snowflake&department=data&limit=5` |
| **5. Download SDR Hiring CSV** | Ready-to-import CSV of employers hiring SDRs | `GET /sdr-hiring.csv` |
| **6. Find Account Executive Postings (30-37d)** | Weekly staffing check for Account Executive listings dated 30 to 37 days ago | `GET /api/recruitment-leads?role=account-executive&maxDays=37` |

## Weekly staffing shortlist

Run [request 6](https://hiring.signalbeam.dev/api/recruitment-leads?role=account-executive&maxDays=37) to find Account Executive postings dated 30 to 37 days ago. Compare each source date and board check with the original employer listing. Employers can refresh a date, so check the role before adding it to your list.

Use `role=sales-development`, `customer-success`, `security-engineer` or `senior-software-engineer` for other titles. Set `maxDays=90` for the wider 30–90 day window. Get a [public CSV](https://hiring.signalbeam.dev/recruitment-leads.csv?source=github) or [match clients privately in the browser](https://hiring.signalbeam.dev/recruitment-leads?source=github). A domain in `domains` was checked even if there are no matching `rows`. Coverage outside this list is unknown.

## Optional capped batch exports

The Postman collection only runs free read-only `GET` requests. When you want a capped batch export of individual listings with per-company limits and deduplication history, review our public Apify examples (an Apify account is required, so check pricing and set a spending cap before running).

- [Jobs by company domain](https://apify.com/danhper/ats-remote-jobs-engine/examples/jobs-by-company-domain)
- [Companies hiring SDRs](https://apify.com/danhper/ats-remote-jobs-engine/examples/companies-hiring-sdrs)

For checking up to 5,000 domains locally in your browser at no cost, use the [free company watchlist](https://hiring.signalbeam.dev/company-watchlist?source=github).
