export type SellerStatus = "pending" | "active" | "rejected" | "suspended";

export function allowedPrevious(target:Exclude<SellerStatus,"pending">, expected?:SellerStatus):SellerStatus[] {
  const states:SellerStatus[]=target==="active" ? ["pending","rejected","suspended"]
    : target==="rejected" ? ["pending"] : ["active"];
  return expected ? states.filter(state=>state===expected) : states;
}

export function sellerApproved(status:unknown) {
  return status==="active";
}
