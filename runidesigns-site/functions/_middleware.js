import {fullLegacy} from "../shared/runi-legacy.mjs";
import {serveLegacy} from "../shared/runi-legacy-public.mjs";
const noStore={"cache-control":"no-store","x-content-type-options":"nosniff"};
export async function onRequest(context){
 const {request,env}=context;
 if(!["GET","HEAD"].includes(request.method))return context.next();
 const path=new URL(request.url).pathname.replace(/\/+$/,"");
 const founder=path==="/tap"||path==="/showcase/runi-designs"||path==="/runi-tap/showcase/runi-designs";
 const directory=path==="/runi-tap/showcase";
 const mundo=path==="/tap/mundo-latino";
 const opaque=/^\/showcase\/[a-f0-9]{32}$/.test(path);
 const vcf=path==="/brian-estevez-runi-designs.vcf"||path==="/mundo-latino.vcf";
 if(!founder&&!directory&&!mundo&&!opaque&&!vcf)return context.next();
 if(!env.RUNI_DB)return context.next();
 const showcase=founder&&path!=="/tap"||opaque;
 let rec;
 try{rec=await fullLegacy(env.RUNI_DB,mundo||opaque||path==="/mundo-latino.vcf"?"mundo":"founder");}catch{
  // Do not reveal a previously hidden showcase if its preference is unavailable.
  if(showcase||directory)return new Response("Showcase temporarily unavailable.",{status:503,headers:noStore});
  return new Response("Digital profile temporarily unavailable.",{status:503,headers:noStore});
 }
 if(opaque&&path!=="/showcase/"+rec.showcaseId)return context.next();
 const hidden=["archived","deleted"].includes(rec.lifecycle)||["archived","deleted","restored"].includes(rec.showcaseLifecycle);if(!directory&&(["archived","deleted"].includes(rec.lifecycle)||showcase&&hidden))return new Response("This digital profile is currently unavailable.",{status:404,headers:noStore});
 if(rec.published&&!directory&&(showcase||rec.tapPublished)){if(vcf){if(!rec.profile.saveContact)return new Response(null,{status:404,headers:noStore});const u=new URL(request.url);u.searchParams.set("asset","contact");return serveLegacy({...context,request:new Request(u,request)},rec,false);}return serveLegacy(context,rec,showcase);}
 if(showcase&&!rec.content.listed)return new Response("This showcase is currently unavailable.",{status:404,headers:{...noStore,"x-robots-tag":"noindex"}});
 const res=await context.next();
 if(!res.ok||!res.headers.get("content-type")?.includes("text/html"))return res;
 const c=rec.content,r=new HTMLRewriter();
 const text=(selector,value)=>r.on(selector,{element:e=>e.setInnerContent(value)});
 const href=(selector,value)=>r.on(selector,{element:e=>e.setAttribute("href",value)});
 if(directory){if(hidden||rec.published||!c.listed)r.on("#founder-showcase-tile",{element:e=>e.remove()});}
 else if(rec.saved){
  if(founder){text(".profile .eyebrow",c.headline);text(".profile .introduction",c.bio);href('.quick-actions a[href="https://www.instagram.com/runidesignsllc/"]',c.instagram);href('.quick-actions a[href="https://shoprunidesigns.etsy.com/"]',c.store);}
  if(mundo){text(".identity-copy .eyebrow",c.headline);text(".identity-copy .intro",c.bio);text(".identity-copy .translation",c.translation);}
 }
 const headers=new Headers(res.headers);headers.set("cache-control","no-store");headers.delete("content-length");headers.delete("etag");
 return r.transform(new Response(res.body,{status:res.status,headers}));
}
