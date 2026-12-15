# Look Up Employer Careers Links in n8n Cloud

Import one of the read-only `GET` requests below into an n8n **HTTP Request** node to resolve company domains to employer careers pages. `https://hiring.signalbeam.dev` requires no account, credential, or API key.

Shared job counts, role searches, and CSV exports are paused (`hiringCountsAvailable: false`). Use these requests only to locate employer careers pages for manual review—never to claim verified vacancies or trigger automated emails or outreach.

## Option 1: Fetch the static directory once (private lists)

When matching a private spreadsheet or prospect list (up to 500 domains), fetch the full static directory once with no query parameters so your domains are never sent to SignalBeam:

```sh
curl -H 'Accept: application/json' 'https://hiring.signalbeam.dev/links.json'
```

Follow the [n8n HTTP Request Import cURL steps](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest#import-curl-command) for a manual check:

1. Add an **HTTP Request** node (v3 or newer) to an inactive workflow canvas and stay on **Parameters**.
2. Select **Import cURL**, paste the command above, and choose **Import**.
3. Select **Execute step** once and inspect `employers[]`, `reviewDate`, and `hiringCountsAvailable` (`false`).
4. Match up to 500 bare domains locally (trim whitespace, lowercase, remove one leading `www.`, and compare on exact `domain`), or run [`node check-hiring.mjs --links`](../../README.md#match-domains-locally-from-the-terminal) offline after downloading.

## Option 2: Resolve 1 to 20 public domains directly

When querying 1 to 20 public employer domains that are safe to disclose in an HTTPS request, call `/api/links` with one `domain` parameter per company:

```sh
curl -H 'Accept: application/json' 'https://hiring.signalbeam.dev/api/links?domain=stripe.com&domain=example.org'
```

- Pass 1 to 20 bare domains (`stripe.com`, `linear.app`) without schemes, paths, email addresses, or extra parameters (`title` and `source` are rejected with HTTP 400).
- `results[]` keeps the exact request order.

| Status / HTTP code | Meaning |
| --- | --- |
| `matched` (`200`) | Returns `name`, `provider`, and `boardUrl`. Open `boardUrl` directly to check whether any roles are open. |
| `unknown` (`200`) | Domain is absent from the reviewed directory; `name`, `provider`, and `boardUrl` are `null`. Check the employer's website directly. |
| `400` | Request had 0 or more than 20 domains, non-bare domains, or unsupported query parameters. Fix the input before retrying. |
| `503` (`index_paused`) | Returned by paused legacy routes (`/api/jobs`, `/api/company`, `/api/signals`, `*.csv`). Stop retrying and do not treat `503` as zero openings. |

For corrections to directory links, email [contact@signalbeam.dev](mailto:contact@signalbeam.dev).
