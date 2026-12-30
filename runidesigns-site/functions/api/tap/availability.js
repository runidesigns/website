import {validSlug} from "../../../shared/runi-profile.mjs";
export async function onRequestGet({request,env}){
 const slug=new URL(request.url).searchParams.get("slug");
 const reply=(data,status=200)=>Response.json(data,{status,headers:{"cache-control":"no-store"}});
 if(!validSlug(slug))return reply({available:false,error:"This address is invalid or reserved."},400);
 if(!env.RUNI_DB)return reply({available:false,error:"Profile reservations are not enabled yet. You can preview your design."},503);
 try{const row=await env.RUNI_DB.prepare("SELECT slug FROM tap_addresses WHERE slug=?").bind(slug).first();return reply({available:!row});}catch{return reply({available:false,error:"Address verification is temporarily unavailable."},503);}
}
