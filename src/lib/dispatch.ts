import { z } from "zod";

export const dispatchRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("supplier"), reference: z.string().trim().min(1).max(100).optional() }),
  z.object({ action: z.literal("courier"), tracking: z.string().trim().min(1).max(100).optional(), carrier: z.string().trim().min(1).max(60).optional() }),
  z.object({ action: z.literal("collect"), receipt: z.string().trim().min(1).max(100) }),
  z.object({ action: z.literal("return"), reference: z.string().trim().min(1).max(100) })
]);
export const supplierReply = z.object({ reference:z.string().trim().min(1).max(100) });
export const courierReply = z.object({ tracking:z.string().trim().min(1).max(100), carrier:z.string().trim().min(1).max(60) });

export function collectionMinor(isCod:boolean, total:number) {
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Invalid order total");
  return isCod ? total : 0;
}
