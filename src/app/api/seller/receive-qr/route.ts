import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import QRCode from "qrcode";
import { requireSeller } from "@/lib/auth/admin";
import { isAppError, parseOrThrow, ValidationError } from "@/lib/errors";
import { rateLimiter } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { sellerQrSchema,prepareQr } from "@/lib/payments/sellerQr";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    const { sellerId } = await requireSeller();
    const rate = await rateLimiter.check(`seller-receive-qr:${sellerId}`, 60, 60);
    if (!rate.allowed) return NextResponse.json({error:"Wait a moment before generating more codes."},{status:429});
    const input=parseOrThrow(sellerQrSchema,await request.json().catch(()=>null));
    let result;
    try { result=prepareQr(input); }
    catch(e){throw new ValidationError(e instanceof Error?e.message:"Verify the account details.");}
    const {kind,account,payload}=result;
    const qrDataUrl=await QRCode.toDataURL(payload,{errorCorrectionLevel:"M",margin:5,width:800});
    const {data,error}=await createSupabaseAdminClient().rpc("issue_seller_qr",{
      p_seller:sellerId,p_request:input.requestId,p_provider:input.provider,p_kind:kind,
      p_amount:input.amount,p_suffix:account.slice(-4),
      p_fingerprint:createHash("sha256").update(JSON.stringify([input.requestId,input.provider,payload])).digest("hex")
    });
    if(error) throw error;
    if(data!=="ok") return NextResponse.json({error:data==="limit"?"QR allowance exhausted. Contact admin.":data==="expired"?"QR plan expired. Contact admin.":"Check your access and refresh."},{status:403});
    return NextResponse.json({qrDataUrl,account,kind,merchant:result.merchant,amount:input.amount},{headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    if (isAppError(error)) return NextResponse.json({error:error.publicMessage},{status:error.statusCode});
    return NextResponse.json({error:"QR unavailable. Retry the same request."},{status:500});
  }
}
