# Product lookup API keys

Product lookups work with no keys. These two free keys make them better. How the provider chain works is in `docs/product-table.md`.

## To do

- [ ] Get a USDA FoodData Central key and add `USDA_FDC_API_KEY`
- [ ] Get an openFDA key and add `OPENFDA_API_KEY`
- [ ] Add both to production's environment too
- [ ] Restart the server

## USDA FoodData Central (`USDA_FDC_API_KEY`)

- What it's for: branded US foods (provider 3 in the chain).
- Without it: USDA is never asked. The server logs one warning at startup: `USDA_FDC_API_KEY is not set`.
- Free limit: 1,000 requests an hour per key.
- Sign up: https://fdc.nal.usda.gov/api-key-signup (a key from https://api.data.gov/signup/ also works). Just a name and an email; the key arrives by email right away.

## openFDA (`OPENFDA_API_KEY`)

- What it's for: OTC drug barcodes (UPCs starting with 3; provider 1 in the chain).
- Without it: still works, but limited to about 1,000 lookups a day per server IP (we cap it at 900).
- With it: 120,000 lookups a day (we cap it at 100,000).
- Sign up: https://open.fda.gov/apis/authentication/ and click "Get API key". Just an email.

## Adding them

Add to `.env` locally (and to production's environment):

```
OPENFDA_API_KEY="your-openfda-key"
USDA_FDC_API_KEY="your-usda-key"
```

Restart the server afterwards (`npm run dev`, or redeploy). Env vars are read at startup.

## Check it worked

- The USDA startup warning is gone from the server log.
- Scan a branded food that Open Food Facts doesn't know: it should save with `source = USDA_FDC`.
- Scan an OTC drug (UPC starting with 3): it should save with `source = OPENFDA`.

## No key needed

- Open Food Facts (also covers Open Beauty, Pet Food and Products Facts).
- UPCitemdb free trial (about 100 lookups a day; no paid plan used).
