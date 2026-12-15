# Try the SignalBeam Hiring Directory API in Postman

Import [signalbeam-hiring-api.postman_collection.json](signalbeam-hiring-api.postman_collection.json) into Postman for a read-only walkthrough of `https://hiring.signalbeam.dev`. No API key, account, scripts, or payment is required. You can also inspect the [OpenAPI specification](https://hiring.signalbeam.dev/openapi.json) or run the same requests manually in [n8n Cloud](n8n-cloud.md).

Shared job listings, opening counts, historical feeds, and CSV/XLSX index exports are paused for source permissions review (`hiringCountsAvailable: false`). Directory endpoints return employer careers links only; a matched link never establishes open roles.

## Quick start

1. In Postman, choose **Import** and paste the raw collection URL, or select the local `signalbeam-hiring-api.postman_collection.json` file:

```text
https://raw.githubusercontent.com/danhper/company-hiring-signals/main/workflows/hiring-api/signalbeam-hiring-api.postman_collection.json
```

2. Open **1. Match Public Domains to Careers Links (First Call)** and select **Send** to resolve `stripe.com`, `linear.app`, and `example.org` in request order.
3. Replace or repeat `domain` parameters for 1 to 20 bare public domains (such as `figma.com`). Do not add `title`, `source`, URL paths, or email addresses—extra parameters return HTTP 400.

## Included requests

| Request | Purpose | Endpoint |
| --- | --- | --- |
| **1. Match Public Domains to Careers Links (First Call)** | Resolve 1–20 public employer domains in input order | `GET /api/links?domain=stripe.com&domain=linear.app&domain=example.org` |
| **2. Download Static Careers Directory (Local Matching)** | Fetch the full `employers[]` list once without sending domains | `GET /links.json` |
| **3. Check Directory & Paused Index Status** | Inspect directory availability, `reviewDate`, and `sharedIndex: "paused"` | `GET /api/health` |
| **4. Fetch OpenAPI 3.1 Specification** | Inspect the machine-readable schema for `/api/links` and `/api/health` | `GET /openapi.json` |

## Privacy and paused endpoints

- **Private domain lists (up to 500 domains)**: `GET /api/links` transmits the requested domains to `hiring.signalbeam.dev`. Keep private prospect or customer lists off query strings: instead, fetch `GET /links.json` once and match locally with [`check-hiring.mjs --links`](../../README.md#match-domains-locally-from-the-terminal) or in your browser at [hiring.signalbeam.dev](https://hiring.signalbeam.dev/).
- **Paused job-index routes**: Former routes such as `/api/company`, `/api/jobs`, `/api/signals`, `/sdr-hiring.csv`, and `/api/recruitment-leads` return HTTP 503 with `code: "index_paused"`. Stop polling those routes and never interpret an unavailable or `unknown` response as zero vacancies.

Report stale or inaccurate employer links to [contact@signalbeam.dev](mailto:contact@signalbeam.dev).
