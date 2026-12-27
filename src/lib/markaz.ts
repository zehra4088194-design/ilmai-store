import {inflateRawSync} from "node:zlib";
import {adminCreateProductSchema} from "@/validators/product";

export const maxBytes=8*1024*1024;
export type MarkazInfo={id:string;images:string[];skus:string[]};
function invalid():never {throw Error("Choose the original Markaz Shopify XLSX export, without re-saving it.");}

// Markaz exports a single inline-string sheet. Read only that entry, never extract files.
function sheet(b:Buffer){
  const end=b.length-22;
  if(end<0||end>maxBytes||b.readUInt32LE(end)!==0x06054b50)invalid();
  let pos=b.readUInt32LE(end+16);
  for(let i=0;i<b.readUInt16LE(end+10);i++){
    if(b.readUInt32LE(pos)!==0x02014b50)invalid();
    const len=b.readUInt16LE(pos+28);
    if(b.toString("utf8",pos+46,pos+46+len)==="xl/worksheets/sheet1.xml"){
      const offset=b.readUInt32LE(pos+42),method=b.readUInt16LE(pos+10);
      if(b.readUInt32LE(offset)!==0x04034b50||![0,8].includes(method))invalid();
      const start=offset+30+b.readUInt16LE(offset+26)+b.readUInt16LE(offset+28);
      const data=b.subarray(start,start+b.readUInt32LE(pos+20));
      const xml=method===8?inflateRawSync(data,{maxOutputLength:maxBytes}):data;
      if(xml.length!==b.readUInt32LE(pos+24))invalid();
      return xml.toString("utf8");
    }
    pos+=46+len+b.readUInt16LE(pos+30)+b.readUInt16LE(pos+32);
  }
  return invalid();
}

const entities:Record<string,string>={lt:"<",gt:">",amp:"&",quot:'"',apos:"'",nbsp:" "};
const decode=(s:string)=>s.replace(/&(lt|gt|amp|quot|apos|nbsp|#\d{1,7});/g,(_,k:string)=>entities[k]??String.fromCodePoint(Number(k.slice(1))));
type Row=Record<string,string>;
export function readMarkaz(file:Buffer){
  const xml=sheet(file);
  if(!xml.endsWith("</worksheet>")||/<!|<f[ >]|t="s"/.test(xml))invalid();
  const headers=new Map<string,string>(),groups=new Map<string,Row[]>();
  let count=0;
  for(const row of xml.split("<row ").slice(1)){
    if(++count>5001)invalid();
    const fields:Row=Object.create(null);
    for(const cell of row.split("<c ").slice(1)){
      const key=cell.match(/^r="([A-Z]+)\d+"/)?.[1];
      const value=cell.match(/<(?:t(?: [^>]*)?|v)>([^<]*)<\/(?:t|v)>/);
      if(!key||!value)invalid();
      const text=decode(value[1]!).trim();
      if(count===1)headers.set(key,text);
      else fields[headers.get(key)??""]=text;
    }
    if(count===1)continue;
    const handle=fields.Handle;
    if(!handle)invalid();
    if(!groups.has(handle))groups.set(handle,[]);
    groups.get(handle)!.push(fields);
  }
  if(!groups.size||groups.size>500)invalid();
  return [...groups].map(([handle,rows])=>{
    const first=rows[0]!, id=handle.match(/-mkz-(\d+)$/)?.[1];
    if(!id||!first.Title)invalid();
    const images=new Set<string>(),skus=new Set<string>();
    const description=decode((first["Body (HTML)"]||"").replace(/<a\b[^>]*>[^<]*<\/a>/gi,"")
      .replace(/<\/(p|li)>|<br\s*\/?>/gi,"\n").replace(/<[^>]*>/g,"")).trim();
    const variants=[];
    let blocked=false;
    for(const r of rows){
      if(/\b(china|pre[ -]?paid|no cod|cod not available|advance payment)\b/i.test(Object.values(r).join(" ")))blocked=true;
      const url=r["Image Src"];
      if(url){
        if(!/^https:\/\/(www\.)?markaz\.app\/api\/export\/image\//.test(url)||!new URL(url).pathname.startsWith("/api/export/image/"))invalid();
        images.add(url);
      }
      const sku=r["Variant SKU"];
      if(!sku&&url&&!r["Variant Price"])continue;
      const price=r["Variant Price"]??"";
      if(!sku?.startsWith("MKZ-"+id+"-")||!/^MKZ-\d+-\d+$/.test(sku)||skus.has(sku)||
         !/^\d{1,8}(\.\d{1,2})?$/.test(price)||Number(price)<=0||r["Variant Requires Shipping"]!=="TRUE")invalid();
      skus.add(sku);
      variants.push({sku,name:[1,2,3].map(n=>r["Option"+n+" Value"]).filter(Boolean).join(" / ")||"Default",
        priceMinor:Math.round(Number(price)*100),stockQuantity:Number(r["Variant Inventory Qty"]||0),
        isDefault:variants.length===0,requiresShipping:true});
    }
    if(!variants.length||variants.length>200||images.size>50)invalid();
    const input=adminCreateProductSchema.parse({slug:"markaz-"+id,title:first.Title,description,variants,
      productType:"physical",status:"draft",fulfillmentMode:"third_party",basePriceMinor:variants[0]!.priceMinor});
    return {input,info:{id,images:[...images],skus:[...skus]},blocked:blocked||!/cash on delivery/i.test(description)};
  });
}
