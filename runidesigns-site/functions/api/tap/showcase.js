import {lifecycle,blocked} from "../../../shared/runi-lifecycle.mjs";
import {fullLegacyDirectory,legacyPublicRecord,legacyImage} from "../../../shared/runi-legacy.mjs";
import {profileVisible} from "../../../shared/runi-membership.mjs";
import {projection,showcaseThumbnail} from "../../../shared/runi-profile.mjs";
export async function onRequestGet({env}){
 const response=entries=>Response.json({entries},{headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});
 if(!env.RUNI_DB)return response([]);
 try{
 const all=(await env.RUNI_DB.prepare("SELECT * FROM tap_profiles WHERE showcase_approved=1 AND content_json IS NOT NULL ORDER BY slug LIMIT 250").all()).results||[];
 const rows=[];for(const row of all){if(!blocked(await lifecycle(env.RUNI_DB,"profile",row.slug))&&!blocked(await lifecycle(env.RUNI_DB,"showcase",row.slug)))rows.push(row);}
 const legacy=(await fullLegacyDirectory(env.RUNI_DB)).flatMap(rec=>{const p=legacyPublicRecord(rec);if(!p||!rec.showcaseUrl)return [];return [{name:p.business||p.name,description:p.bio||"",category:p.category||"",preview:showcaseThumbnail(p),url:rec.showcaseUrl,image:p.showImage?(rec.imageKey?rec.showcaseUrl+"?asset=image":rec.useOriginalImage?legacyImage(rec.id):null):null}];});
 return response([...legacy,...rows.filter(row=>profileVisible(row)&&row.membership_status!=="expired"&&row.showcase_id).flatMap(row=>{const p=projection(JSON.parse(row.content_json),true);if(!p)return [];const name=p.business||p.name;if(!name)return [];return [{name,description:p.bio||"",category:p.category||"",preview:showcaseThumbnail(p),url:"/showcase/"+encodeURIComponent(row.showcase_id)+"/",image:p.showImage&&row.image_key?"/showcase/"+encodeURIComponent(row.showcase_id)+"/?asset=image":null}];})]);
 }catch{return response([]);}
}
