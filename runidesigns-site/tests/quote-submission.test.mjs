import test from "node:test";
import assert from "node:assert/strict";
import {deflateSync} from "node:zlib";
import {onRequest} from "../functions/api/quote.js";

// Synthetic images are real PNGs, not customer artwork. No external services are contacted.
function chunk(type,data){
 const name=Buffer.from(type),payload=Buffer.concat([name,data]);let crc=0xffffffff;
 for(const byte of payload){crc^=byte;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 const h=Buffer.alloc(4),c=Buffer.alloc(4);h.writeUInt32BE(data.length);c.writeUInt32BE((crc^0xffffffff)>>>0);
 return Buffer.concat([h,payload,c]);
}
function png(width=1200,height=750){
 const h=Buffer.alloc(13);h.writeUInt32BE(width,0);h.writeUInt32BE(height,4);h[8]=8;h[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",h),chunk("IDAT",deflateSync(Buffer.alloc(height*(width*3+1),0))),chunk("IEND",Buffer.alloc(0))]);
}
const card=png(),logo=png(40,40),host="preview.example.com";
function form(tier="blank",overrides={}){
 const f=new FormData();
 const values={name:"Synthetic Test",email:"test@example.com",phone:"+1 614 555 0100",product:"Runi Tap Digital Card",quantity:"1",message:"TEST: simulated engraving quote",studio_card:"1",front_mode:"name",front_name:"Example Studio",front_name_size:"100",front_name_rendered_size:"38",front_font:"arial",back_logo:"0",back_layout:"signature",back_divider:"1",back_icons:"0",back_scale:"100",design_reviewed:"1",card_tier:tier,"cf-turnstile-response":"mock-token",...(tier==="direct"?{direct_url:"https://example.com/contact",destination_confirmed:"1"}:{}),...overrides};
 for(const [key,value] of Object.entries(values))if(value!==null)f.set(key,String(value));
 f.set("preview_front",new Blob([card],{type:"image/png"}),"front.png");
 f.set("preview_back",new Blob([card],{type:"image/png"}),"back.png");
 return f;
}
let ip=0;
function harness(t,{verify={},notifierStatus=200,db=false,secret=true,failStorage=false}={}){
 const saved=new Map(),notifications=[],orders=[],verification=[];
 t.mock.method(globalThis,"fetch",async(url,options)=>{
   assert.equal(url,"https://challenges.cloudflare.com/turnstile/v0/siteverify");
   verification.push(JSON.parse(options.body));
   return Response.json({success:true,action:"quote-request",hostname:host,...verify});
 });
 const env={...(secret?{TURNSTILE_SECRET_KEY:"test-only"}:{}),
  QUOTE_UPLOADS:{
   async get(key){const v=saved.get(key);return v?{json:async()=>JSON.parse(v.toString())}:null;},
   async put(key,value){if(failStorage&&key.startsWith("quotes/"))throw Error("Mock storage failure");saved.set(key,typeof value==="string"?Buffer.from(value):Buffer.from(await new Response(value).arrayBuffer()));},
   async delete(keys){for(const k of [].concat(keys))saved.delete(k);}
  },
  QUOTE_NOTIFIER:{async fetch(url,options){assert.equal(url,"https://runi-quote-notifier.internal/notify");notifications.push(JSON.parse(options.body));return new Response("mock",{status:notifierStatus});}}
 };
 if(db)env.RUNI_DB={prepare(sql){assert.match(sql,/INSERT INTO tap_orders/);return {bind(...args){return {async run(){orders.push({sql,args});return {meta:{changes:1}};}};}};}};
 async function send(f){const r=await onRequest({env,request:new Request("https://"+host+"/api/quote",{method:"POST",headers:{"cf-connecting-ip":"192.0.2."+String(++ip)},body:f})});return {status:r.status,body:await r.json()};}
 const quoteKeys=()=>[...saved.keys()].filter(k=>k.startsWith("quotes/"));
 return {send,env,saved,notifications,orders,verification,quoteKeys,record:()=>JSON.parse(saved.get(quoteKeys().find(k=>k.endsWith("/request.json"))).toString())};
}
test("Blank quote stores exact front/back PNGs, correct pricing and sends notification payload",async t=>{
 const h=harness(t);const r=await h.send(form("blank",{quantity:"2"}));
 assert.equal(r.status,201);assert.equal(r.body.ok,true);assert.equal(r.body.notificationSent,true);
 const rec=h.record();assert.equal(rec.quoteId,r.body.quoteId);assert.equal(rec.tapOrder.tier,"blank");assert.equal(rec.tapOrder.pricingCents.total,7998);assert.equal(rec.tapOrder.destination,null);assert.equal(rec.artwork,null);
 assert.equal(rec.engraving.frontName,"Example Studio");assert.equal(rec.engraving.frontNameSize,100);assert.equal(rec.engraving.frontNameRenderedSize,38);assert.equal(rec.engraving.frontFont,"arial");assert.equal(rec.engraving.reviewed,true);assert.equal(rec.engraving.backLayout,"signature");assert.equal(rec.engraving.backDivider,true);
 for(const side of ["front","back"]){assert.deepEqual(h.saved.get(rec.previews[side].key),card);assert.equal(rec.previews[side].width,1200);}
 assert.deepEqual(h.notifications,[rec]);assert.equal(h.verification.length,1);
});
test("Direct quote stores original artwork, permanent destination and optional database order",async t=>{
 const h=harness(t,{db:true});const f=form("direct",{quantity:"3",front_mode:"logo",front_name:null,back_logo:"1",back_layout:"modern",back_icons:"1",direct_url:"https://example.com/contact"});
 f.set("artwork",new Blob([logo],{type:"image/png"}),"logo.png");
 f.set("estimated_total","1"); // deliberately forged client estimate
 const r=await h.send(f);assert.equal(r.status,201);
 const rec=h.record();assert.equal(rec.tapOrder.pricingCents.total,14997);assert.equal(rec.tapOrder.destination,"https://example.com/contact");assert.equal(rec.tapOrder.destinationConfirmed,true);
 assert.equal(rec.engraving.backLogo,true);assert.equal(rec.engraving.backLayout,"modern");assert.equal(rec.engraving.backIcons,true);assert.deepEqual(h.saved.get(rec.artwork.key),logo);assert.deepEqual(h.notifications,[rec]);
 assert.equal(h.orders.length,1);assert.ok(h.orders[0].args.includes(14997));assert.ok(h.orders[0].args.includes("https://example.com/contact"));
});
test("invalid engraving selections, missing approval/name/logo and invalid price inputs never create quotes",async t=>{
 const h=harness(t);
 for(const [overrides,error] of [
 [{front_mode:"logo"},/upload your logo/i],
 [{back_logo:"1"},/upload your logo/i],
 [{front_name:""},/name to engrave/i],
 [{front_name_size:"250"},/front name size/i],
 [{front_name_size:"55",front_name_rendered_size:"76"},/front name size/i],
 [{front_font:"unknown"},/front name size/i],
 [{back_layout:"unknown"},/back design/i],
 [{back_scale:"500"},/back design/i],
 [{design_reviewed:null},/review/i],
 [{phone:""},/phone/i],
 [{quantity:"0"},/quantity/i],
 [{quantity:"1.5"},/quantity/i],
 [{card_tier:"unknown"},/selection/i],
 [{destination_confirmed:"0"},/destination/i],
 [{direct_url:"javascript:alert(1)"},/destination/i]
 ]){const r=await h.send(form("direct",overrides));assert.equal(r.status,400,JSON.stringify(overrides));assert.match(r.body.error,error);}
 assert.equal(h.quoteKeys().length,0);assert.equal(h.notifications.length,0);
});
test("missing or invalid previews and unsupported engraving artwork rejected",async t=>{
 const h=harness(t);
 let f=form();f.delete("preview_back");let r=await h.send(f);assert.equal(r.status,400);assert.match(r.body.error,/both card preview/i);
 f=form();f.set("preview_front",new Blob([logo],{type:"image/png"}),"front.png");r=await h.send(f);assert.equal(r.status,400);assert.match(r.body.error,/dimensions/i);
 f=form("blank",{front_mode:"logo"});f.set("artwork",new Blob(["not image"],{type:"application/pdf"}),"logo.pdf");r=await h.send(f);assert.equal(r.status,400);
 assert.equal(h.quoteKeys().length,0);assert.equal(h.notifications.length,0);
});
test("Turnstile rejects wrong hostname even with a successful token",async t=>{
 const h=harness(t,{verify:{hostname:"another.example.com"}});const r=await h.send(form());assert.equal(r.status,400);assert.equal(h.quoteKeys().length,0);assert.equal(h.notifications.length,0);
});
test("Turnstile rejects wrong action",async t=>{
 const h=harness(t,{verify:{action:"other"}});const r=await h.send(form());assert.equal(r.status,400);assert.equal(h.quoteKeys().length,0);
});
test("missing token or missing verification configuration fails closed",async t=>{
 const h=harness(t,{secret:false});assert.equal((await h.send(form())).status,503);h.env.TURNSTILE_SECRET_KEY="test-only";assert.equal((await h.send(form("blank",{"cf-turnstile-response":null}))).status,400);assert.equal(h.quoteKeys().length,0);assert.equal(h.verification.length,0);
});
test("honeypot suppresses notifications and quote writes",async t=>{
 const h=harness(t);const r=await h.send(form("blank",{website:"spam.example.com"}));assert.equal(r.status,200);assert.equal(h.quoteKeys().length,0);assert.equal(h.notifications.length,0);assert.equal(h.verification.length,0);
});
test("notification failure does not discard an already stored quote or claim email success",async t=>{
 const h=harness(t,{notifierStatus:503});const r=await h.send(form());assert.equal(r.status,201);assert.equal(r.body.notificationSent,false);assert.equal(h.record().quoteId,r.body.quoteId);
});
test("storage failure cannot report a successful quote or send a notification",async t=>{
 const h=harness(t,{failStorage:true});const r=await h.send(form());assert.equal(r.status,500);assert.equal(r.body.ok,false);assert.equal(h.notifications.length,0);assert.equal(h.quoteKeys().length,0);
});

test("custom name size and effective rendered size survive quote storage",async t=>{const h=harness(t);const r=await h.send(form("blank",{front_name_size:"175",front_name_rendered_size:"60",front_font:"georgia"}));assert.equal(r.status,201);const e=h.record().engraving;assert.equal(e.frontNameSize,175);assert.equal(e.frontNameRenderedSize,60);assert.equal(e.frontFont,"georgia");});
