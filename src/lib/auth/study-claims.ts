import {z} from "zod";

const claims=z.object({
  iss:z.literal("https://ilmai.study"),aud:z.literal("https://ilmai.store"),
  sub:z.string().uuid(),jti:z.string().uuid(),email:z.string().email().max(254),
  email_verified:z.literal(true),iat:z.number().int(),exp:z.number().int()
});
export function studyClaims(input:unknown,now=Date.now()){
  const parsed=claims.safeParse(input);
  if(!parsed.success)return null;
  const c=parsed.data;
  if(c.iat>now+5000||c.exp<=now||c.exp<=c.iat||c.exp-c.iat>120000)return null;
  return c;
}
export function studyIdentity(c:z.infer<typeof claims>,user:{
  email?:string;email_confirmed_at?:string;app_metadata:Record<string,unknown>
}){
  // Never trust legacy profile links or user-editable metadata alone.
  return !!user.email_confirmed_at && user.app_metadata.store_study_subject===c.sub &&
    user.email?.toLowerCase()===c.email.toLowerCase();
}
