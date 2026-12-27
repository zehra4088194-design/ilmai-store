# IlmAI Store | Pakistan checkout and dispatch

## Stage the release

Deploy this branch to a private staging environment with a separate test database first. Both Compose files pass the settings to the web service. No new Supabase migration is required. Keep the existing Supabase and payment settings.

In Coolify open the store resource → Environment Variables. Set these runtime variables and redeploy. For local development use .env.local with Next.js or .env with Compose, then restart.

```dotenv
COD_ENABLED=true
FLASHIP_ENABLED=false
```

Both features default to off. COD accepts Pakistan delivery for physical products and books in PKR. A single unit can be purchased. The automatic three-unit discount remains. New orders are COD only. Turning COD off pauses checkout. Digital downloads, services and coupon codes are unavailable for new orders. Printed IlmAI notes sync as PKR books with notes- slugs. Keep the slug for city pricing. For manual printed copies select Book with shipping enabled, PKR pricing and available stock.

## Choose who ships

In Admin → Products open a new or existing physical product or book. Under **Who ships this product?** select a mode and save.

- **Third-party · Direct** is the default, including older products with no selection. Arrange the order directly with the supplier. Give them only their items and the collection amount displayed for their parcel. Under Admin → Orders enter Company and Tracking / reference and click Save tracking. No supplier or courier booking request is made.
- **Local · I ship it** means you source, pack and ship the goods. Save existing tracking manually or enable Flaship below. Checkout never books a shipment. Only items marked Local when ordered and still Local at booking are eligible. Earlier orders cannot be opted in retroactively.

Mixed orders support one parcel per mode. Discounts are allocated proportionally, with the single shipping fee on Local. The local merchandise share is rounded to whole rupees and the direct parcel gets the exact balance. Never collect the full order twice. Prepaid parcels collect zero. If several suppliers ship separately within one mode, coordinate tracking outside the store.

## Optional Flaship booking

Use the [Flaship integration guide](https://flaship.pk/help/integrations/). Register the pickup location, verify courier assignment and rates, and obtain an integration key in the partner account. With the key already exported in a trusted shell, read the catalog.

```sh
curl --fail --silent --show-error -H "X-API-KEY: $FLASHIP_API_KEY" https://partners.flaship.pk/api/integration/catalog/
```

Add these server runtime variables. Replace the placeholders with account values. Never commit the key or use a NEXT_PUBLIC_ prefix.

```dotenv
FLASHIP_API_KEY=<private partner key>
FLASHIP_PICKUP_ID=<pickup ID from catalog>
FLASHIP_COMPANY=<exact assigned company from catalog>
FLASHIP_SERVICE=overnight
```

Choose a supported service for the route (overnight, overland or detain). Only after approval set FLASHIP_ENABLED=true and redeploy. In Admin → Orders verify the address, collection amount and availability. Enter packed weight in kilograms and confirm Book local courier. This sends customer shipping details to Flaship and can incur fees. An uncertain response blocks automated retries. Check the portal for the order number with suffix -L and save the confirmed tracking manually. If no booking exists, arrange one manually. Do not submit a second booking while reconciling.

## Cash, returns and verification

COD commits inventory when ordered. Cancel an unshipped pending order to restock. For an in-progress COD order confirm external cancellation or return of every parcel first, then enter the reference and use Return entire order. Partial returns and automatic refunds are not supported. Reconcile any failed restock with inventory reservations.

After every parcel has tracking, delivery and full remittance, enter the receipt reference and select Confirm cash received. Check orders.metadata.cod_receipt and payment_status against your statement. There is no automated supplier stock sync or cash reconciliation.

Before release keep Flaship disabled. Test guest and signed-in checkout, stock, rejection of retired payment endpoints and digital-only products, invalid phones, and a mixed COD basket. Verify separate tracking, totals, cancellation, return and settlement with test records. Run npm run typecheck, npm run lint, npm run build and the unit tests. Disable both flags and redeploy to stop new COD orders and API bookings. Reconcile outstanding shipments before rolling back code.

## HHC supplier fulfillment

In Coolify set the web runtime secret HHC_APP_KEY to a fresh HHC app key registered to https://ilmai.store. Both Compose files pass it through. HHC_BP_ID is optional. If set it must be the ID of an active verified business profile, not the App ID. Without it the default verified profile or sole verified profile is used. Preserve all previous COD and Flaship settings. No schema change.

After redeploy open Admin → Products → Import from HHC. Activate a new key once, then check business profiles. Search and import drafts. Set per-unit markup and the store's delivery fee in whole PKR. Choose bulky when needed. Only enabled variants are imported. Stock and images are a snapshot with remote images as fallback until a local photo is uploaded. Review availability, SKU, prices, category and content rights before publishing. Imported products remain HHC when edited. Never copy a key into product fields.

Checkout commits inventory and consumes the cart without contacting HHC. In Admin → Requests → Pending, check delivery details and select Confirm & send to HHC. Decline cancels the whole pending order and restores stock. Confirmation checks city and quote before claiming the single supplier submission for the HHC portion. If the quote fails, correct the issue before confirming again. After the submission claim, ambiguous results require manual reconciliation. Accepted records the admin decision, so check the separate supplier status for booking success.

Markaz orders require manual placement by SKU. Accepting other COD requests moves them to processing. Continue dispatch in Orders. Multiple HHC stores may split this into multiple shipments. The store's existing single delivery charge goes to the first parcel (local, manual, HHC, Markaz, then seller), so include supplier costs in the markup. Orders that cannot cover HHC's quote are refused before supplier submission.

Use Admin → Orders to inspect HHC references and refresh supplier status. Booking is not delivery. Verify courier tracking and enter it manually. Complete cancellations, returns and reattempts on HHC before any corresponding local adjustment. For rejected, check, or stuck preparing/sending states reconcile in HHC by reference before manual intervention. No blind repeat bookings. Keep normal local, manual and seller tracking and cash reconciliation. Unpublish HHC listings to pause new supplier orders.

### Selecting HHC drafts

Set margin, delivery and any bulky option before selecting. Tick one item to start immediately or use Select page for the remaining eligible listings on that page. Continue searching in the same tab as imports run. Each selection keeps its original settings. Untick queued work to remove it. Failed imports can be retried individually. Keep the tab open until pending reaches zero. Closing it stops waiting jobs. Search again to see existing imports. Imported listings are never automatically published or repriced.
