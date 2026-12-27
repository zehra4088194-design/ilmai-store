import "server-only";
import {createHmac,timingSafeEqual} from "node:crypto";
import {studyClaims} from "./study-claims";

export function verifyStoreHandoffToken(token:string){
  const secret=process.env.STORE_HANDOFF_SECRET;
  if(!secret||token.length>8192)return null;
  const parts=token.split(".");
  const [body,signature]=parts;
  if(parts.length!==2||!body||!signature||!/^[0-9a-f]{64}$/.test(signature))return null;
  const digest=createHmac("sha256",secret).update(body).digest();
  if(!timingSafeEqual(Buffer.from(signature,"hex"),digest))return null;
  try{return studyClaims(JSON.parse(Buffer.from(body,"base64url").toString("utf8")));}
  catch{return null;}
}
