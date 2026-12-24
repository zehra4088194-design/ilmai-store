# IlmAI Store dispatch

Deploy to staging first. Both Compose files pass optional runtime variables to web only. No migration is required for this branch. Leave COD_ENABLED unset to retain prepaid-only checkout. Set COD_ENABLED=true and restart the web service to offer cash for Pakistan orders consisting solely of PKR books and physical products. Basket discounts remain automatic at three units. Coupon codes require prepaid checkout because their reservations expire before courier settlement.

## Order desk

On Admin → Orders, check the address and availability before booking. Enter an existing supplier reference and then the existing carrier and tracking number for manual fulfillment. Empty fields request a booking through a configured HTTPS adapter. Do not use both an external supplier that ships directly and a separate courier for the same parcel. For supplier-managed shipments, record its existing tracking manually. One supplier and one shipment per order are supported. Only use the full-order workflow when all lines can ship together.

COD inventory is committed at placement, not after cash is collected. Cancel pending orders to restock. After booking, first confirm an external cancellation or physical return, then record its reference and restock. Review pending COD orders daily. Confirm full cash receipt and delivery only with a courier receipt. The receipt is stored on orders.metadata.cod_receipt and order payment_status, not the prepaid payments table. Reconcile against the courier statement. No automatic remittance matching, supplier stock sync, or COD refund payouts. If a restock RPC fails after cancellation, reconcile the committed reservation before adjusting inventory.

## Adapter contract

Use server-only environment secrets. Never include credentials in Git. The URLs must implement the following contract or be middleware that translates to your vendor API. No vendor is enabled by default.

- SUPPLIER_BOOKING_URL and SUPPLIER_BOOKING_TOKEN. POST JSON with orderNumber and items (variantId, title, variant, quantity). Map variantId to supplier SKU in the adapter. Return HTTP 200 with {"reference":"PO-123"}.
- COURIER_BOOKING_URL and COURIER_BOOKING_TOKEN. Same fields plus supplierReference, recipient (shipping address including phone), currency and collectMinor. Divide PKR minor units by 100 for providers expecting rupees. Never collect on prepaid orders. Return HTTP 200 with {"carrier":"Example","tracking":"PK123"}.

Both use Authorization Bearer and Idempotency-Key (stage plus order UUID). Enforce deduplication in the adapter. Only configure trusted processors approved to handle the data. Requests time out after 12 seconds. An uncertain provider response locks automatic rebooking. Check the vendor portal and enter the existing reference manually. If no booking exists, create one manually before recording it.

## Staging acceptance

Check guest and signed-in single-item checkout, three-unit pricing, wallet proof, digital delivery and standalone shopkeeper QR. Verify wrong country, mixed basket, no stock and invalid phone rejection. Confirm order visibility, receipt cookies, supplier timeout reconciliation, prepaid collection of zero, cancellation, return, and COD settlement using test records. Do not enable real dispatch during these tests. Disable COD_ENABLED and remove adapter configuration to stop new bookings. Settle outstanding COD orders before reverting code.
