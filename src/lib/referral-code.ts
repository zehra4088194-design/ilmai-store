import {randomBytes} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";

export async function ensureReferralCode(db:SupabaseClient,userId:string):Promise<string>{
  // A fresh signal opts each lookup out of request memoization. A parallel
  // render can have created the row since this request's first empty read.
  async function lookup(){
    const {data,error}=await db.from("referral_codes").select("code").eq("user_id",userId)
      .abortSignal(new AbortController().signal).maybeSingle();
    if(error) throw new Error(error.message);
    return data?.code as string|undefined;
  }
  const existing=await lookup();
  if(existing) return existing;
  for(let attempt=0;attempt<5;attempt++){
    const code=randomBytes(3).toString("hex").toUpperCase();
    const {data,error}=await db.from("referral_codes")
      .upsert({user_id:userId,code},{onConflict:"user_id",ignoreDuplicates:true})
      .select("code").maybeSingle();
    if(error && error.code!=="23505") throw new Error(error.message);
    if(data?.code) return data.code;
    const winner=await lookup();
    if(winner) return winner;
    // A generated code belonged to another user. Retry with a fresh code.
  }
  throw new Error("Referral code could not be created.");
}
