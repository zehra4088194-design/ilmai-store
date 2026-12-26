import {verifyCRC} from "./paymentQr";

function fields(s:string){
  const tags=new Map<string,string>();
  while(s.length){
    const id=s.slice(0,2);
    const length=Number(s.slice(2,4));
    if(!/^\d{4}/.test(s)||length<1||length+4>s.length||tags.has(id)){
      throw Error("Invalid or duplicate merchant QR field.");
    }
    tags.set(id,s.slice(4,length+4));
    s=s.slice(length+4);
  }
  return tags;
}

// Preserve issuer-specific data, including transaction and terminal references.
// Structural validation cannot establish who issued it or whether it is still live.
export function readBusinessQr(payload:string){
  if(payload.length>2048||!/^[ -~]+$/.test(payload)||!payload.startsWith("000201010212")||
    !/6304[A-F0-9]{4}$/.test(payload)||!verifyCRC(payload)){
    throw Error("Choose a fresh, amount-specific JazzCash Business QR. Static or damaged codes cannot be used.");
  }
  const t=fields(payload);
  const rail=fields(t.get("28")??"");
  const account=rail.get("02")??"";
  const merchant=t.get("59")?.trim();
  const value=t.get("54")??"";
  if(t.get("53")!=="586"||t.get("58")!=="PK"||!merchant||!t.get("60")||
    !/^\d{4}$/.test(t.get("52")??"")||!t.has("63")||
    rail.get("00")!=="3c336cd90c864749894fd482cc807792"||!rail.get("01")||
    !/^PK\d{2}JCMA[A-Z0-9]{16}$/.test(account)){
    throw Error("Expected a Pakistani JazzCash Business QR with a Raast merchant account.");
  }
  if(!/^[1-9]\d{0,9}(?:\.00)?$/.test(value)) throw Error("Use a whole-rupee PKR request.");
  return {merchant,account,amount:Number(value)};
}
