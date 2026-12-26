export async function readBusinessImage(file:File) {
  if(file.size>8*1024*1024||!/^image\/(png|jpeg|webp)$/.test(file.type))
    throw Error("Choose a PNG, JPEG or WebP screenshot up to 8 MB.");
  const {default:decode}=await import("jsqr");
  const image=await createImageBitmap(file);
  try{
    const canvas=document.createElement("canvas");
    const scale=Math.min(1,2048/Math.max(image.width,image.height));
    canvas.width=Math.round(image.width*scale);
    canvas.height=Math.round(image.height*scale);
    const ctx=canvas.getContext("2d");
    if(!ctx) throw Error("This browser cannot read the image.");
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    const qr=decode(pixels.data,pixels.width,pixels.height);
    if(!qr) throw Error("QR unreadable. Try a clear screenshot with all four edges visible.");
    const {readBusinessQr}=await import("@/lib/payments/merchantQr");
    const {merchant,amount,account}=readBusinessQr(qr.data);
    return {merchant,amount,suffix:account.slice(-4),payload:qr.data};
  } finally {image.close();}
}
