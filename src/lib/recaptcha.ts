import "server-only";
import {checkCaptcha} from "./checkout-security";

export async function verifyTurnstile(token:string|null|undefined,action:string){
  return checkCaptcha(token,action,process.env.TURNSTILE_SECRET_KEY,process.env.NODE_ENV==="production");
}
