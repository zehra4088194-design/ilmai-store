import test from "node:test";
import assert from "node:assert/strict";
import {readMarkaz} from "./markaz";

// Minimal stored worksheet with sparse rows matching the original export.
function fixture(body="Cash on delivery",image="https://www.markaz.app/api/export/image/sample.webp",qty="",second=""){
  const handle="shirt-mkz-123";
  const rows=[
    ["Handle","Title","Body (HTML)","Variant SKU","Variant Price","Variant Requires Shipping","Option1 Value","Image Src","Variant Inventory Qty"],
    [handle,"Shirt &amp; top",body,"MKZ-123-11","2300","TRUE","S",image,qty],
    [handle,"","","MKZ-123-12","2499.50","TRUE","M","",second],
    [handle,"","","","","","",image+"?second"]
  ];
  const data=Buffer.from("<worksheet><sheetData>"+rows.map((row,i)=>
    '<row r="'+(i+1)+'">'+row.map((v,j)=>v?'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t>'+v+'</t></is></c>':"").join("")+"</row>"
  ).join("")+"</sheetData></worksheet>");
  const name=Buffer.from("xl/worksheets/sheet1.xml");
  const local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(name.length,26);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(name.length,28);
  central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,10);end.writeUInt32LE(30+name.length+data.length,16);
  return Buffer.concat([local,name,data,central,name,end]);
}
test("Markaz groups sparse variant and image rows into a single unpublished product",()=>{
  const products=readMarkaz(fixture());
  assert.equal(products.length,1);
  const {info,input,blocked}=products[0]!;
  assert.equal(blocked,false);
  assert.equal(input.title,"Shirt & top");
  assert.equal(input.status,"draft");
  assert.equal(info.images.length,2);
  assert.deepEqual(input.variants.map(v=>[v.name,v.priceMinor,v.stockQuantity]),[["S",230000,0],["M",249950,0]]);
});
test("Unconfirmed COD and unsupported exports cannot enter the COD catalog",()=>{
  for(const text of ["China cash on delivery","Prepaid only","unknown"])
    assert.equal(readMarkaz(fixture(text))[0]!.blocked,true);
  assert.throws(()=>readMarkaz(fixture(undefined,"https://example.com/bad")));
  assert.throws(()=>readMarkaz(Buffer.from("bad")));
});

test("A fresh export distinguishes blank quantities from explicit zero by SKU",()=>{
  assert.deepEqual(readMarkaz(fixture())[0]!.quantities,{});
  assert.deepEqual(readMarkaz(fixture(undefined,undefined,"0","5"))[0]!.quantities,{"MKZ-123-11":0,"MKZ-123-12":5});
  assert.deepEqual(readMarkaz(fixture(undefined,undefined,"","2"))[0]!.quantities,{"MKZ-123-12":2});
  for(const value of ["-1","1.1","1e2","n/a","2147483648"])assert.throws(()=>readMarkaz(fixture(undefined,undefined,value)));
});
