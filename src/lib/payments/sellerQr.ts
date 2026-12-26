import {z} from "zod";
import {crc16CCITT,DEFAULT_JAZZCASH_MERCHANT_ID,formatPkMobile,generatePaymentPayload,jazzcashMerchantIdFromMobile} from "./paymentQr";

export const sellerQrSchema=z.object({
  requestId:z.string().uuid(),
  provider:z.enum(["bank","jazzcash","easypaisa"]),
  amount:z.number().int().min(1).max(9999999999),
  mobile:z.string().max(24).optional(),
  iban:z.string().max(40).optional(),
  bank:z.string().max(4).optional(),
});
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
  let mobile="";
  if(provider!=="bank"){
    if(!input.mobile || !/^\+?[0-9 ()-]+$/.test(input.mobile)) throw Error("Enter your wallet number.");
    mobile=formatPkMobile(input.mobile);
  }
  // A mobile alone does not identify an arbitrary wallet IBAN. Only preserve
  // the existing, previously confirmed JazzCash mapping for that exact account.
  if(provider==="jazzcash" && !input.iban && jazzcashMerchantIdFromMobile(mobile)===DEFAULT_JAZZCASH_MERCHANT_ID){
    return {kind:"jazzcash",account:mobile,payload:generatePaymentPayload(amount,undefined,DEFAULT_JAZZCASH_MERCHANT_ID)};
  }
  if(provider!=="bank" && !input.iban){
    const label=provider==="easypaisa"?"Easypaisa":"JazzCash";
    return {kind:"details",account:mobile,payload:[label, mobile, "PKR "+amount,"Manual transfer only. Verify recipient before paying."].join("\n")};
  }
  const account=validateIban(input.iban??"");
  if(provider==="bank" && input.bank && input.bank!==account.slice(4,8)) throw Error("Selected bank and IBAN do not match.");
  // SBP interoperable P2P QR, dynamic amount, Raast scheme 30.
  const body="0002020102120202300424"+account+"05"+String(String(amount).length).padStart(2,"0")+amount+"1004";
  return {kind:"raast",account,payload:body+crc16CCITT(body)};
}
