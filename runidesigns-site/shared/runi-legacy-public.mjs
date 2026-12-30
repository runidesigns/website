import {renderProfile,projection,vcard} from "./runi-profile.mjs";
import {legacyImage} from "./runi-legacy.mjs";
import {html,headers} from "./runi-public-profile.mjs";
export async function serveLegacy(context,rec,publicView=false){
 const p=publicView?rec.approved&&projection(rec.profile,true):projection(rec.profile);
 if(!p)return html("<p>This showcase is currently unavailable.</p>",404);
 const asset=new URL(context.request.url).searchParams.get("asset");
 if(asset==="image"){
  if(!p.showImage)return new Response(null,{status:404,headers});
  if(rec.imageKey){const f=await context.env.QUOTE_UPLOADS?.get(rec.imageKey);return f?new Response(f.body,{headers:{...headers,"content-type":"image/png"}}):new Response(null,{status:404,headers});}
  if(rec.useOriginalImage)return context.env.ASSETS.fetch(new URL(legacyImage(rec.id),context.request.url));
  return new Response(null,{status:404,headers});
 }
 if(asset==="contact"){if(!p.save)return new Response(null,{status:404,headers});return new Response(vcard(p),{headers:{...headers,"content-type":"text/vcard; charset=utf-8","content-disposition":'attachment; filename="contact.vcf"'}});}
 return html(renderProfile(p,{image:p.showImage?(rec.imageKey?"?asset=image":rec.useOriginalImage?legacyImage(rec.id):""):"",saveUrl:p.save?"?asset=contact":""}));
}
