import {readBusinessQr} from "./merchantQr";
import {z} from "zod";
import {crc16CCITT} from "./paymentQr";

export const sellerQrSchema=z.object({
  businessPayload:z.string().min(1).max(2048).optional(),
  requestId:z.string().uuid(),
  provider:z.enum(["bank","jazzcash","easypaisa"]),
  amount:z.number().int().min(1).max(9999999999),
  iban:z.string().max(40),
  bank:z.string().max(4).optional(),
}).strict();
export function validateIban(input:string){
  const account=input.replace(/\s/g,"").toUpperCase();
  if(!/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(account)) throw Error("Enter a 24-character Pakistani IBAN.");
  let remainder=0;
  for(const c of account.slice(4)+account.slice(0,4)){
    const n=parseInt(c,36);
    remainder=(remainder*(n<10?10:100)+n)%97;
  }
  if(remainder!==1) throw Error("IBAN checksum failed. Check the account in your banking app.");
  return account;
}

export function prepareQr(input:z.infer<typeof sellerQrSchema>){
  const {provider,amount}=input;
  const account=validateIban(input.iban);
  if(input.businessPayload!==undefined){
    const business=readBusinessQr(input.businessPayload);
    if(provider!=="jazzcash"||business.account!==account) throw Error("Receiving IBAN does not match the business QR.");
    if(business.amount!==amount) throw Error("Amount mismatch. Generate a fresh QR in JazzCash Business for this amount.");
    return {kind:"jazzcash",account,merchant:business.merchant,payload:input.businessPayload};
  }
  const code=account.slice(4,8);
  if(provider==="jazzcash" && code!=="JCMA") throw Error("Use the IBAN from your JazzCash account.");
  if(provider==="easypaisa" && code!=="TMFB") throw Error("Use the IBAN from your Easypaisa account.");
  if(provider==="bank" && input.bank && input.bank!==account.slice(4,8)) throw Error("Selected bank and IBAN do not match.");
  // SBP interoperable P2P QR, dynamic amount, Raast scheme 30.
  const body="0002020102120202300424"+account+"05"+String(String(amount).length).padStart(2,"0")+amount+"1004";
  return {kind:"raast",account,payload:body+crc16CCITT(body)};
}
