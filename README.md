# Company hiring signals — employer careers directory
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-danhper-company-hiring-signals-b45abc61/badge.svg)](https://www.tensorblock.co/mcp/servers/github-danhper-company-hiring-signals-b45abc61)


Match company domains to reviewed public employer careers pages (`Greenhouse`, `Ashby`, and `Lever`) locally from your terminal, in your browser, or over read-only REST and MCP.

> **Status notice:** Shared job listings, opening counts, title searches, historical change feeds, and CSV/XLSX index exports are **paused** pending source permissions review ([status details](https://hiring.signalbeam.dev/status)). Directory lookups return employer careers links only (`hiringCountsAvailable: false`). Neither a matched link nor an unknown domain establishes open roles or zero vacancies.

[Browser matcher](https://hiring.signalbeam.dev/) · [Local CLI (`--links`)](#match-domains-locally-from-the-terminal) · [REST API & Postman](workflows/hiring-api/) · [Connect MCP](#connect-the-hosted-mcp-server) · [Agent skill](skills/company-hiring-signals/SKILL.md) · [Website research in n8n](workflows/company-research/) · [Service status](https://hiring.signalbeam.dev/status)

## Match domains locally from the terminal

With Node.js 22 or newer, download [`check-hiring.mjs`](check-hiring.mjs) (zero npm packages), verify its SHA-256 digest (`d31eea9aac0e688a715f1e62eec8ca666e6b92f8c323810572efbee0fdeacde3`) before writing or running it, and pass `--links`. The CLI fetches [`https://hiring.signalbeam.dev/links.json`](https://hiring.signalbeam.dev/links.json) **once** with no query string and matches up to **500 bare domains** locally—your input domains are never transmitted.

```sh
(
  set -euC
  test ! -e check-hiring.mjs && test ! -L check-hiring.mjs || { echo "Refusing to overwrite existing check-hiring.mjs" >&2; exit 1; }
  tmp="$(mktemp "${TMPDIR:-/tmp}/check-hiring.XXXXXX")"
  trap 'rm -f "$tmp"' EXIT
  curl -fsSL https://raw.githubusercontent.com/danhper/company-hiring-signals/main/check-hiring.mjs -o "$tmp"
  if command -v shasum >/dev/null 2>&1; then
    printf '%s  %s\n' 'd31eea9aac0e688a715f1e62eec8ca666e6b92f8c323810572efbee0fdeacde3' "$tmp" | shasum -a 256 -c -
  else
    printf '%s  %s\n' 'd31eea9aac0e688a715f1e62eec8ca666e6b92f8c323810572efbee0fdeacde3' "$tmp" | sha256sum -c -
  fi
  cat "$tmp" > check-hiring.mjs
)
```

If checksum verification fails, nothing is written; check the latest [README](https://github.com/danhper/company-hiring-signals/blob/main/README.md) or run `git pull` in a clone. You can also verify manually with `shasum -a 256 check-hiring.mjs` (macOS) or `sha256sum check-hiring.mjs` (Linux) against `d31eea9aac0e688a715f1e62eec8ca666e6b92f8c323810572efbee0fdeacde3`, then run:

```sh
# Match explicit company domains
node check-hiring.mjs --links stripe.com linear.app example.org

# Read a private domain list from stdin (one per line, or comma/semicolon separated) and write formula-safe CSV
node check-hiring.mjs --links --csv < domains.txt > careers-links.csv

# Output machine-readable JSON
printf 'stripe.com\nfigma.com\nexample.org\n' | node check-hiring.mjs --links --json
```

### CLI behavior and safeguards

- **`--links` is required**: Legacy job-count invocations (such as omitting `--links` or passing `--title`) exit with code `2` before any network call so existing scripts never mistake a careers link for open vacancies.
- **Input normalization and limits**: Accepts 1 to 500 bare domains via positional arguments, piped `stdin`, or `--stdin` / `-`. Trims whitespace, lowercases, strips one leading `www.`, and deduplicates in first-seen order. URLs with schemes/paths, email addresses, IP literals, >500 entries, or >256 KiB of stdin exit with code `2` before contacting the network.
- **Output formats**:
  - Default text prints one line per unique domain (`matched` with employer name, provider, and `boardUrl`, or `unknown`) plus the directory `reviewDate`.
  - `--json` returns `{ "results": [...], "reviewDate": "YYYY-MM-DD", "hiringCountsAvailable": false }`.
  - `--csv` writes `domain,status,name,provider,boardUrl,reviewDate` with CRLF line endings, quoting cells and prefixing leading formula triggers (`=`, `+`, `-`, `@`, tabs/newlines, and fullwidth equivalents) with `'`.
- **Fail-closed directory checks**: Redirects, HTTP errors, invalid JSON, non-HTTPS `boardUrl` values, or paused directory metadata fail closed with exit code `1`.

## Match in a browser or via REST API

- **Private list in the browser (up to 500 domains)**: Paste domains at [hiring.signalbeam.dev](https://hiring.signalbeam.dev/). Matching runs locally in the browser and downloads CSV without uploading your list.
- **Public REST lookup (1 to 20 public domains)**:

```sh
curl -fsS 'https://hiring.signalbeam.dev/api/links?domain=stripe.com&domain=example.org'
```

Repeat `domain` 1 to 20 times with no extra query parameters (`title` and `source` return HTTP 400). Results keep your input order and never include job counts. Queries to `/api/links` send the requested domains to `hiring.signalbeam.dev`; use [`/links.json`](https://hiring.signalbeam.dev/links.json) or `check-hiring.mjs --links` for private lists.

See the [OpenAPI 3.1 schema](https://hiring.signalbeam.dev/openapi.json), [Postman collection](workflows/hiring-api/), and [n8n Cloud HTTP Request guide](workflows/hiring-api/n8n-cloud.md).

## Connect the hosted MCP server

`https://hiring.signalbeam.dev/mcp` is a free, read-only Streamable HTTP MCP server hosted by SignalBeam. No local server, API key, or payment is required.

For [Claude Code](https://code.claude.com/docs/en/mcp):

```sh
claude mcp add --transport http signalbeam-hiring https://hiring.signalbeam.dev/mcp
```

For [Cursor](https://cursor.com/docs/context/mcp), merge [mcp.json](mcp.json) into `.cursor/mcp.json`.

| Purpose | Tool | Example arguments |
| --- | --- | --- |
| Find careers page links for 1–20 public employer domains | `find_careers_pages` | `{"domains":["stripe.com","linear.app","example.org"]}` |

MCP tool calls disclose `domains` to `hiring.signalbeam.dev`. Keep private prospect lists local with `check-hiring.mjs --links` or the browser matcher. Treat destination pages as external untrusted content and open `boardUrl` directly to check current vacancies.

## Use in Gemini CLI or as an agent skill

Install the Gemini CLI extension from this repository:

```sh
gemini extensions install https://github.com/danhper/company-hiring-signals
gemini mcp list
```

The manifest ([gemini-extension.json](gemini-extension.json)) registers `signalbeam-hiring` with `find_careers_pages` and loads the [`company-hiring-signals`](skills/company-hiring-signals/SKILL.md) skill.

To install the standalone instruction skill with the [skills CLI](https://github.com/vercel-labs/skills):

```sh
npx skills add https://hiring.signalbeam.dev --list
npx skills add danhper/company-hiring-signals --skill company-hiring-signals
```

## Workflow compatibility notes

- **Company website research (`workflows/company-research/`)**: [Preview one public website free](https://signalbeam.dev/company-research?source=github) to see its source and available links. The manual [n8n website research template](workflows/company-research/) inspects authorized public company homepages (visible technology, mail DNS, DMARC, and careers links where available) with an offline cost preview. Shared hiring counts and job history options are disabled.
- [Notes for older spreadsheets](workflows/sdr-hiring/README.md) explain the pause and how to interpret saved snapshots. The historical workbook is no longer distributed.
- The [manual board check](workflows/job-watchlist/) supports sites you have permission to check. Its fictional example has no job-result charge. You can recover old exports, but shared-index searches remain paused.

## Verify offline

```sh
node --test tests/*.test.mjs workflows/hiring-api/*.test.mjs
```

The [MIT license](LICENSE) covers the CLI, skill, and configuration examples. Destination careers pages belong to their respective publishers under their own terms. Do not use directory matches for automated outreach or claims of verified vacancies. Contact [contact@signalbeam.dev](mailto:contact@signalbeam.dev) for directory corrections or removal requests.
