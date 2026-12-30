import {renderLegacyBody,legacyDocument,legacyTemplate} from "./runi-legacy-render.mjs";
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
  if(rec.useOriginalImage)return Response.redirect(new URL(legacyImage(rec.id),context.request.url),302);
  return new Response(null,{status:404,headers});
 }
 if(asset==="contact"){if(!p.save)return new Response(null,{status:404,headers});return new Response(vcard(p),{headers:{...headers,"content-type":"text/vcard; charset=utf-8","content-disposition":'attachment; filename="contact.vcf"'}});}
 const template=legacyTemplate(rec,publicView),image=p.showImage?(rec.imageKey?"?asset=image":rec.useOriginalImage?legacyImage(rec.id):""):"",saveUrl=p.save?"?asset=contact":"";
 if(template!=="standard"){const extras=publicView?{headline:p.bio?rec.extras.headline:"",share:false}:rec.extras;return new Response(legacyDocument(template,renderLegacyBody(template,p,{...extras,image,saveUrl,publicView}),{title:p.name||p.business}),{headers:{...headers,"content-type":"text/html; charset=utf-8","content-security-policy":"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'"}});}
 return html(renderProfile(p,{image,saveUrl}));
}
