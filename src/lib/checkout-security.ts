import {isIP} from "node:net";

// Only count trusted, appending proxies from the server end of the chain.
// Without a verified proxy boundary, share a conservative rate-limit bucket.
export function forwardedAddress(request:Request,hops:number){
  if(!Number.isInteger(hops)||hops<1||hops>10)return "unknown";
  const ip=request.headers.get("x-forwarded-for")?.split(",").at(-hops)?.trim();
  if(!ip||!isIP(ip)||ip.includes("%"))return "unknown";
  return isIP(ip)===6?new URL("http://["+ip+"]").hostname:ip;
}

export async function checkCaptcha(token:string|null|undefined,action:string,
  secret:string|undefined,production:boolean,verify=fetch){
  if(!secret?.trim())return !production;
  if(!token?.trim()||token.length>2048)return false;
  try{
    const response=await verify("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
      method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
      body:new URLSearchParams({secret,response:token}),cache:"no-store",
      signal:AbortSignal.timeout(5000),redirect:"error"
    });
    if(!response.ok)return false;
    const data=await response.json();
    return data?.success===true&&data.action===action&&
      (!production || data.hostname==="ilmai.store" || data.hostname==="www.ilmai.store");
  }catch{return false;}
}
