import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import QRCode from "qrcode";
import { requireSeller } from "@/lib/auth/admin";
import { isAppError, parseOrThrow, ValidationError } from "@/lib/errors";
import { rateLimiter } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import {AccountRoleService} from "@/services/AccountRoleService";
import { counterSchema,counterQr } from "@/lib/payments/sellerQr";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    const { sellerId } = await requireSeller();
    const rate = await rateLimiter.check(`seller-receive-qr:${sellerId}`, 60, 60);
    if (!rate.allowed) return NextResponse.json({error:"Wait a moment before generating more codes."},{status:429});
    const input=parseOrThrow(counterSchema,await request.json().catch(()=>null));
    const admin=createSupabaseAdminClient();
    const {data:{user},error:lookupError}=await admin.auth.admin.getUserById(sellerId);
    if(!user || lookupError) throw new Error("Account unavailable");
    const saved={mobile:AccountRoleService.readPayoutMobile(user),prefix:user.app_metadata?.jazzcash_prefix};
    let result;
    try { result=counterQr(input,saved); }
    catch(e){throw new ValidationError(e instanceof Error?e.message:"Verify the account details.");}
    const {mobile,account,payload}=result;
    const qrDataUrl=await QRCode.toDataURL(payload,{errorCorrectionLevel:"M",margin:5,width:800});
    const {data,error}=await createSupabaseAdminClient().rpc("issue_seller_qr",{
      p_seller:sellerId,p_request:input.requestId,p_provider:"jazzcash",p_kind:"jazzcash",
      p_amount:input.amount,p_suffix:account.slice(-4),
      p_fingerprint:createHash("sha256").update(JSON.stringify([input.requestId,"jazzcash",payload])).digest("hex")
    });
    if(error) throw error;
    if(data!=="ok") return NextResponse.json({error:data==="limit"?"QR allowance exhausted. Contact admin.":data==="expired"?"QR plan expired. Contact admin.":"Check your access and refresh."},{status:403});
    let remembered=true;
    if(saved.mobile!==mobile||saved.prefix!==account.slice(0,14)){
      try{await AccountRoleService.savePayoutMobile(sellerId,mobile,account.slice(0,14));}
      catch{remembered=false;}
    }
    return NextResponse.json({qrDataUrl,mobile,remembered,amount:input.amount},{headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    if (isAppError(error)) return NextResponse.json({error:error.publicMessage},{status:error.statusCode});
    return NextResponse.json({error:"QR unavailable. Retry the same request."},{status:500});
  }
}
