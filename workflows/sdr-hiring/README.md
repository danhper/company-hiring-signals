# SDR hiring lookup (paused)

Shared SDR job counts, posting feeds, `/sdr-hiring.csv`, `/companies-hiring-sdrs`, and shared-index exports are **paused** pending source permissions review (`HTTP 503`, `code: "index_paused"`, `hiringCountsAvailable: false`). See [service status](https://hiring.signalbeam.dev/status) for details.

## Legacy workbook compatibility

- Do not rely on `signalbeam-sdr-hiring-lookup.xlsx` for current openings or hiring activity. Any rows inside an existing copy are a static historical snapshot from 14 December 2026.
- Refreshing the **Source** tab from `https://hiring.signalbeam.dev/sdr-hiring.csv` is unavailable while the shared job index is paused (`HTTP 503`). Never treat an unavailable feed or an unlisted domain as zero SDR openings or a hiring freeze.

## Match a domain list to employer careers pages instead

If you have a list of up to 500 company domains and want to locate each employer's public careers page without sharing your list, match locally against the static careers directory and check SDR roles on the employer's page directly:

1. **From the terminal (zero dependencies, Node.js 22+)**:
   Run [`check-hiring.mjs`](../../check-hiring.mjs) from the toolkit root with `--links`. It downloads `https://hiring.signalbeam.dev/links.json` once and matches your list locally without transmitting any input domain:

   ```sh
   node check-hiring.mjs --links --csv < domains.txt > careers-links.csv
   ```

2. **In your browser**:
   Open [hiring.signalbeam.dev](https://hiring.signalbeam.dev/), paste up to 500 bare domains (one per line), match locally in the browser, and download `careers-links.csv`.

3. **Review destinations manually**:
   For `matched` rows, open `boardUrl` (`careers_url`) under the employer's own site terms to verify whether SDR or sales development roles are currently listed. For `unknown` rows, check the company's homepage directly. Do not trigger automated outreach or claim verified vacancies from directory matches alone.

Contact [contact@signalbeam.dev](mailto:contact@signalbeam.dev) with corrections or removal requests for public employer links.
