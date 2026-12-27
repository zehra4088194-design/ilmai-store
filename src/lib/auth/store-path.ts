const origin="https://relative.invalid";
export function safeStorePath(value:string|null|undefined, fallback="/account"){
  if(!value)return fallback;
  // Route query parameters are already decoded. Also reject encoded separators
  // and controls if a nested redirect decodes a path a second time.
  for(const candidate of [value,value.replace(/%([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))]){
    if(!candidate.startsWith("/")||candidate.startsWith("//")||candidate.includes("\\")||
       Array.from(candidate).some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127))return fallback;
    try{
      const url=new URL(candidate,origin);
      if(url.origin!==origin||url.pathname.startsWith("//"))return fallback;
    }catch{return fallback;}
  }
  return value;
}
