import "server-only";
import {checkCaptcha} from "./checkout-security";

export async function verifyRecaptcha(token:string|null|undefined,action:string,minScore=0.5){
  return checkCaptcha(token,action,minScore,process.env.RECAPTCHA_SECRET_KEY,process.env.NODE_ENV==="production");
}
