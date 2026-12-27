import {validQuantity} from "./supplier-stock";
import {inflateRawSync} from "node:zlib";
import {adminCreateProductSchema} from "@/validators/product";

export const maxBytes=8*1024*1024;
export type MarkazInfo={id:string;images:string[];skus:string[]};
function invalid():never {throw Error("Check the Markaz Shopify XLSX headers, SKUs and quantities.");}

// Read only bounded XML entries, never extract files. Excel can move inline
// strings into sharedStrings after a reseller fills in a missing quantity.
function entry(b:Buffer,path:string){
  const end=b.length-22;
  if(end<0||end>maxBytes||b.readUInt32LE(end)!==0x06054b50)invalid();
  let pos=b.readUInt32LE(end+16);
  for(let i=0;i<b.readUInt16LE(end+10);i++){
    if(b.readUInt32LE(pos)!==0x02014b50)invalid();
    const len=b.readUInt16LE(pos+28);
    if(b.toString("utf8",pos+46,pos+46+len)===path){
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
  return undefined;
}

const entities:Record<string,string>={lt:"<",gt:">",amp:"&",quot:'"',apos:"'",nbsp:" "};
const decode=(s:string)=>s.replace(/&(lt|gt|amp|quot|apos|nbsp|#\d{1,7});/g,(_,k:string)=>entities[k]??String.fromCodePoint(Number(k.slice(1))));
type Row=Record<string,string>;
export function readMarkaz(file:Buffer){
  const xml=entry(file,"xl/worksheets/sheet1.xml")?.trim()??invalid();
  if(!xml.endsWith("</worksheet>")||/<!|<f(?:\s|>|\/)/.test(xml))invalid();
  const shared:string[]=[];
  if(xml.includes('t="s"')){
    const strings=entry(file,"xl/sharedStrings.xml")??invalid();
    if(strings.includes("<!"))invalid();
    for(const item of strings.split("<si>").slice(1)){
      const parts=item.split("</si>",1)[0]!;
      const value=Array.from(parts.matchAll(/<t(?: [^>]*)?>([^<]*)<\/t>/g),m=>m[1]).join("");
      shared.push(decode(value).trim());
    }
  }
  const headers=new Map<string,string>(),groups=new Map<string,Row[]>();
  let count=0;
  for(const row of xml.split("<row ").slice(1)){
    if(++count>5001)invalid();
    const fields:Row=Object.create(null);
    for(const cell of row.split("<c ").slice(1)){
      const attrs=cell.split(">",1)[0]!;
      const key=attrs.match(/(?:^|\s)r="([A-Z]+)\d+"/)?.[1];
      if(!key)invalid();
      if(attrs.endsWith("/"))continue;
      const raw=cell.match(/<(?:t(?: [^>]*)?|v)>([^<]*)<\/(?:t|v)>/)?.[1];
      if(raw===undefined){
        if(/<v\s*\/>|<t\s*\/>|^.*?><\/c>/.test(cell))continue;
        invalid();
      }
      const text=attrs.includes('t="s"') ? (shared[validQuantity(raw)??invalid()]??invalid()) : decode(raw).trim();
      if(count===1){
        if(headers.has(key)|| (text && [...headers.values()].includes(text)))invalid();
        headers.set(key,text);
      } else {
        const header=headers.get(key);
        if(!header)continue;
        if(Object.hasOwn(fields,header))invalid();
        fields[header]=text;
      }
    }
    if(count===1)continue;
    const handle=fields.Handle;
    if(!handle)invalid();
    if(!groups.has(handle))groups.set(handle,[]);
    groups.get(handle)!.push(fields);
  }
  if(!groups.size||groups.size>500)invalid();
  const productIds=new Set<string>();
  return [...groups].map(([handle,rows])=>{
    const first=rows[0]!, id=handle.match(/-mkz-(\d+)$/)?.[1];
    if(!id||!first.Title||productIds.has(id))invalid();
    productIds.add(id);
    const quantities:Record<string,number>={};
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
      const cell=r["Variant Inventory Qty"];
      if(cell) quantities[sku]=validQuantity(cell)??invalid();
      variants.push({sku,name:[1,2,3].map(n=>r["Option"+n+" Value"]).filter(Boolean).join(" / ")||"Default",
        priceMinor:Math.round(Number(price)*100),stockQuantity:quantities[sku]??0,
        isDefault:variants.length===0,requiresShipping:true});
    }
    if(!variants.length||variants.length>200||images.size>50)invalid();
    const input=adminCreateProductSchema.parse({slug:"markaz-"+id,title:first.Title,description,variants,
      productType:"physical",status:"draft",fulfillmentMode:"third_party",basePriceMinor:variants[0]!.priceMinor});
    return {input,quantities,info:{id,images:[...images],skus:[...skus]},blocked:blocked||!/cash on delivery/i.test(description)};
  });
}
