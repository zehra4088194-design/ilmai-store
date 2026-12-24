export function canCollect(currency: string, items: { productType: string; unitPrice?: {currency:string} }[]) {
  return currency === "PKR" && items.length > 0 &&
    items.every(item => (!item.unitPrice || item.unitPrice.currency === "PKR") && (item.productType === "physical" || item.productType === "book"));
}

export function pakistaniMobile(phone: string) {
  return /^(?:\+?92|0)3\d{9}$/.test(phone.replace(/[\s()-]/g, ""));
}
