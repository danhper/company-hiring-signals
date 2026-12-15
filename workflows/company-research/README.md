# Company website research in n8n

Use the [manual template](company-research.n8n.json) to get a flat result per requested company, with the source page, check time, public company name, technology, mail provider, DMARC status and careers link where available. The [three example profiles](sample-profiles.json) show selected fields from 14 December 2026. They are dated examples. Shared hiring counts and job history are paused. A careers link tells you where to check for openings.

## Inspect the cost before running

1. Import the template into your n8n editor. It has no saved credentials and no schedule.
2. Inspect **Company input**. The example uses an owned public site. Only provide public sites you are authorized to check. Do not include private URLs, customer details or access tokens.

```json
{"domains":["signalbeam.dev"],"companyResearch":true}
```

3. Execute only **Preview cost**. It validates 1 to 10 inputs, strips page paths, removes duplicate domains and calculates the result-charge limit locally. Single-site input can use `companyUrl` instead of `domains`. Include `companyResearch: true`. Old hiring options fail before any paid request.
4. If you want a paid run, configure an n8n Header Auth credential for **Research companies**. Set its name to `Authorization` and the value to `Bearer` followed by a space and your Apify token. Keep tokens out of the template. Running the full workflow starts a [Company Researcher](https://apify.com/danhper/domain-lead-intelligence/examples/company-researcher) request. The listed rate is $0.003 per successful profile. The template sets the maximum total charge in whole cents, from $0.01 for a single site to $0.03 for ten sites. Check the live listing before approving spend.
5. Inspect **Review company evidence**. The output preserves the input order after deduplication. Check missing, ambiguous or failed records and the run's charge history before retrying. The template makes no automatic retry. A blank field means evidence was unavailable.

Run `node --test smoke.test.mjs` from the directory containing this README to check the manual example offline. Contact [SignalBeam](mailto:contact@signalbeam.dev) for support without sending credentials.
