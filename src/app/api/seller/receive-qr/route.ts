import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSeller } from "@/lib/auth/admin";
import { isAppError, parseOrThrow, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { rateLimiter } from "@/lib/rate-limit";
import { formatPkMobile, generatePaymentQR, jazzcashMerchantIdFromMobile, validateAmount } from "@/lib/payments/paymentQr";
import { AccountRoleService } from "@/services/AccountRoleService";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  amount: z.union([z.number(), z.string()]),
  mobile: z.string().trim().min(7).max(24),
});

export async function POST(request: NextRequest) {
  try {
    const { sellerId } = await requireSeller();
    const rate = await rateLimiter.check(`seller-receive-qr:${sellerId}`, 120, 60);
    if (!rate.allowed) return NextResponse.json({ error: "Too many QR requests. Wait a moment and try again." }, { status: 429 });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("A valid JSON request is required.");
    }
    const input = parseOrThrow(bodySchema, body);

    let amount: number;
    let mobile: string;
    let merchantId: string;
    try {
      amount = validateAmount(input.amount);
      mobile = formatPkMobile(input.mobile);
      merchantId = jazzcashMerchantIdFromMobile(mobile);
    } catch {
      throw new ValidationError("Enter your JazzCash number (03XXXXXXXXX) and a positive whole-rupee price.");
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || AccountRoleService.readPayoutMobile(user) !== mobile) {
      await AccountRoleService.savePayoutMobile(sellerId, mobile);
    }
    const { qrDataUrl } = await generatePaymentQR(amount, undefined, merchantId);
    return NextResponse.json({ qrDataUrl, mobile, amount }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (isAppError(error)) return NextResponse.json({ error: error.publicMessage }, { status: error.statusCode });
    logger.error("POST /api/seller/receive-qr failed", { error: String(error) });
    return NextResponse.json({ error: "The payment QR could not be generated." }, { status: 500 });
  }
}
