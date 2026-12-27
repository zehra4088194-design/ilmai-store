# CJ Dropshipping for IlmAI Store

## Release

Apply the additive Store migration `20261228000100_cj_store.sql` before switching the web service. It keeps the original requests view usable. Redeploy both the web and cron services. Keep credentials in the server runtime.

| Setting | Use |
| --- | --- |
| `CJ_API_KEY` | Paste the activated API key into the web service. Access tokens are obtained on demand. If CJ restricts IPs, authorize the server's outbound address. |
| `CJ_PAYMENT_ENV` | Defaults to `sandbox`. Only an admin can test card checkout there. No sandbox order can be sent to CJ. |
| `SAFEPAY_API_KEY`, `SAFEPAY_SECRET_KEY` | Shared by international checkout services. Set matching keys for the environment in use. Switch to `production` only after merchant approval. |
| `NEXT_PUBLIC_STORE_URL` | Use the HTTPS storefront origin for card returns. |
| `CRON_SECRET` | Use the same existing value on web and cron. Keep the existing checkout Turnstile keys. |

Keep one web replica for the current in-process CJ token, one-request-per-second pacing and delivery cache. Review CJ quotas before running large imports. Use a shared token store and throttling before scaling to multiple replicas. Confirm the USD/PKR rate in store settings.

## Products

1. Go to **Admin → Products → CJ**. Choose an origin warehouse country and a per-unit USD markup. Search and import individual draft listings or open the company/brand controls on a result.
2. Use a result from the intended CJ category. A company import requires a supplier ID returned by CJ. Brand import needs a numeric CJ brand ID and a label. The original product list API must support this filter. If the upstream list omits brand IDs, verify the drafts against CJ before publishing. Choose an optional active store category, preview the count and confirm.
3. The cron worker processes batches every minute. You can pause, resume or stop. Completed drafts remain. A product from the same origin is skipped if already imported. Unsupported entries, changed stock and CJ quotas can reduce the number imported. Check the job counters. CJ list V2 reports at most 6,000 matches per query. Large suppliers may need separate imports for each category and warehouse.
4. Review stock and images. Pick a supplier image or upload a custom cover. Use Products to select individual rows across pages or all filtered results. Publish, move to draft or delete after reviewing the selection. Deletion is permanent. For products with order history use draft.
5. Automatic stock refresh scans rotating batches of published products every 15 minutes. Zero available stock is hidden by default. Unknown counts do not overwrite known inventory.

## Customers and orders

At `/international/cj`, customers choose the shipping country. A country in the selector is a possible destination. An item is shown only if CJ reports a shipping method for its SKU, warehouse country and chosen destination. Checks are cached for up to 15 minutes. Use **Check more products & options** to scan further batches. A fresh route, quantity and postal-code quote is required for checkout. Card payment is in PKR. Orders contain a single variant and quantity. No domestic COD, HHC, Gelato or seller items go through CJ.

A verified Safepay payment appears in **Admin → Requests → Review CJ order**. Only **Confirm & send to CJ** on a paid production order can create the supplier order. Verify delivery and pricing first. Pay CJ separately in My CJ. Check the exact shipping method, final supplier total, destination-specific tax or identity requirements and any missing details there. Declining an order does not refund Safepay. Process refunds manually and reconcile any cancelled supplier orders.

Status checks run every ten minutes, and can also be requested from the order screen. If CJ's response is uncertain, use **Reconcile with CJ** and check the existing order reference in My CJ. Do not place a replacement order without investigating the original. There is no automatic resubmission or supplier payment.

## Checks

Use `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. Run `node --require tsx/cjs tests/cj-check.mjs` for mocked service tests. Run `tests/cj-migration.mjs` with `@electric-sql/pglite` available to the test script from an isolated tools directory and the repository as the working directory. Neither test needs live credentials.
