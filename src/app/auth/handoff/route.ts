import { NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { verifyStoreHandoffToken } from "@/lib/auth/handoff";
import { studyIdentity } from "@/lib/auth/study-claims";
import { safeRedirect } from "@/lib/auth/safe-redirect";
import { AccountRoleService, safeStorePath } from "@/services/AccountRoleService";

export async function GET(request:NextRequest){
  const destination=safeStorePath(request.nextUrl.searchParams.get("next"),"/");
  function finish(path=destination){
    const response=safeRedirect(path);
    response.headers.set("Cache-Control","private, no-store");
    response.headers.set("Referrer-Policy","no-referrer");
    return response;
  }
  const payload=verifyStoreHandoffToken(request.nextUrl.searchParams.get("token")??"");
  if(!payload)return finish();
  try{
    const session=await createSupabaseServerClient();
    if((await session.auth.getUser()).data.user)return finish();
    const admin=createSupabaseAdminClient();
    const receipt=await admin.from("study_handoff_receipts").insert({
      jti:payload.jti,expires_at:new Date(payload.exp).toISOString()
    });
    if(receipt.error)return finish();
    await admin.from("study_handoff_receipts").delete().lt("expires_at",new Date(Date.now()-86400000).toISOString());
    const linked=await admin.from("profiles").select("id").eq("ilmai_study_user_id",payload.sub).maybeSingle();
    if(linked.error)return finish();
    // createUser rejects email collisions. Never recover a collision using generateLink.
    const resolved=linked.data?await admin.auth.admin.getUserById(linked.data.id):
      await admin.auth.admin.createUser({email:payload.email,email_confirm:true,app_metadata:{store_study_subject:payload.sub}});
    const user=resolved.data.user;
    if(resolved.error||!user||!studyIdentity(payload,user))return finish();
    const role=await admin.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();
    if(role.error||role.data)return finish();
    if(!linked.data){
      const bind=await admin.from("profiles").update({ilmai_study_user_id:payload.sub})
        .eq("id",user.id).is("ilmai_study_user_id",null).select("id").single();
      if(bind.error||!bind.data)return finish();
    }
    const link=await admin.auth.admin.generateLink({type:"magiclink",email:payload.email});
    if(link.error||link.data.user.id!==user.id||!studyIdentity(payload,link.data.user)||Date.now()>=payload.exp)return finish();
    const verified=await session.auth.verifyOtp({type:"magiclink",token_hash:link.data.properties.hashed_token});
    if(verified.error||verified.data.user?.id!==user.id){
      await session.auth.signOut({scope:"local"});
      return finish();
    }
    return finish(await AccountRoleService.destinationFor(user,destination));
  }catch{return finish();}
}
