import {lifecycle,blocked} from "./runi-lifecycle.mjs";
import {renderProfile,projection,validSlug,vcard} from "./runi-profile.mjs";
import {profileVisible} from "./runi-membership.mjs";
export const headers={"cache-control":"no-store","x-robots-tag":"noindex, nofollow","x-content-type-options":"nosniff","referrer-policy":"no-referrer"};
export const html=(body,status=200)=>new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Runi Tap</title><link rel="stylesheet" href="/styles/runi-profile.css"></head><body style="margin:0;padding:24px 12px;background:#f7f5ef;font-family:system-ui"><main>'+body+'</main></body></html>',{status,headers:{...headers,"content-type":"text/html; charset=utf-8","content-security-policy":"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'"}});
export async function serveProfile(context,publicView=false){
 const {request,env,params}=context,slug=String(params.slug||"");
 if(!publicView&&slug==="mundo-latino")return context.next();
 if(!(publicView?/^[a-f0-9]{32}$/.test(slug):validSlug(slug))||!env.RUNI_DB)return html('<p>This digital profile is currently unavailable.</p>',404);
 try{
 const row=await env.RUNI_DB.prepare(publicView?"SELECT * FROM tap_profiles WHERE showcase_id=?":"SELECT * FROM tap_profiles WHERE slug=?").bind(slug).first();
 if(!row||blocked(await lifecycle(env.RUNI_DB,"profile",row.slug))||publicView&&blocked(await lifecycle(env.RUNI_DB,"showcase",row.slug))||!profileVisible(row)||publicView&&(!row.showcase_approved||row.membership_status==="expired"||!row.showcase_id))return html('<p>This digital profile is currently unavailable.</p>',404);
 const p=projection(JSON.parse(row.content_json),publicView);
 if(!p)return html('<p>This digital profile is currently unavailable.</p>',404);
 const url=new URL(request.url),asset=url.searchParams.get("asset");
 if(asset==="image"){if(!p.showImage||!row.image_key||!env.QUOTE_UPLOADS)return new Response(null,{status:404,headers});const image=await env.QUOTE_UPLOADS.get(row.image_key);return image?new Response(image.body,{headers:{...headers,"content-type":"image/png"}}):new Response(null,{status:404,headers});}
 if(asset==="contact"){if(!p.save)return new Response(null,{status:404,headers});return new Response(vcard(p),{headers:{...headers,"content-type":"text/vcard; charset=utf-8","content-disposition":'attachment; filename="contact.vcf"'}});}
 return html(renderProfile(p,{image:row.image_key&&p.showImage?"?asset=image":"",saveUrl:p.save?"?asset=contact":""}));
 }catch{return html('<p>This digital profile is currently unavailable.</p>',503);}
}
