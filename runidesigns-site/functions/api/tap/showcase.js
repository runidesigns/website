import {profileVisible} from "../../../shared/runi-membership.mjs";
import {projection,showcaseThumbnail} from "../../../shared/runi-profile.mjs";
export async function onRequestGet({env}){
 const response=entries=>Response.json({entries},{headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});
 if(!env.RUNI_DB)return response([]);
 try{
 const rows=(await env.RUNI_DB.prepare("SELECT * FROM tap_profiles WHERE showcase_approved=1 AND content_json IS NOT NULL ORDER BY slug LIMIT 250").all()).results||[];
 return response(rows.filter(row=>profileVisible(row)&&row.membership_status!=="expired"&&row.showcase_id).flatMap(row=>{const p=projection(JSON.parse(row.content_json),true);if(!p)return [];const name=p.business||p.name;if(!name)return [];return [{name,description:p.bio||"",category:p.category||"",preview:showcaseThumbnail(p),url:"/runi-tap/showcase/"+encodeURIComponent(row.showcase_id)+"/",image:p.showImage&&row.image_key?"/runi-tap/showcase/"+encodeURIComponent(row.showcase_id)+"/?asset=image":null}];}));
 }catch{return response([]);}
}
