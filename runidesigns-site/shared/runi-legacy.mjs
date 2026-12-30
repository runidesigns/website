import {lifecycle} from "./runi-lifecycle.mjs";
import {normalizeProfile,projection} from "./runi-profile.mjs";
// Existing custom cards retain their original templates, URLs and vCards.
const specs=Object.freeze({
 founder:{id:"founder",name:"Runi Designs · Brian Estevez",type:"internal",tapUrl:"/tap/",showcaseUrl:"/showcase/runi-designs/",defaults:{headline:"Premium custom engraving & branding",bio:"I turn names, logos, and meaningful ideas into polished custom products made to leave a lasting impression.",instagram:"https://www.instagram.com/runidesignsllc/",store:"https://shoprunidesigns.etsy.com/",listed:true}},
 mundo:{id:"mundo",name:"Mundo Latino Multi Service",type:"legacy",tapUrl:"/tap/mundo-latino/",showcaseUrl:null,defaults:{headline:"Servicios para nuestra comunidad",bio:"Atención cercana y confiable en Columbus. Estamos aquí para ayudarte.",translation:"Friendly, trusted local support for our community.",listed:false,complimentary:false}}
});
export const legacyIds=Object.freeze(Object.keys(specs));
export function normalizeLegacy(id,raw){
 if(!legacyIds.includes(id)||!raw||typeof raw!=="object")throw Error("Unknown existing profile.");
 const spec=specs[id],out={};
 for(const [key,base] of Object.entries(spec.defaults)){
  const v=raw[key];
  if(typeof base==="boolean"){if(typeof v!=="boolean")throw Error("Invalid profile setting.");out[key]=v;continue;}
  if(typeof v!=="string"||!v.trim()||v.trim().length>(["instagram","store","facebook"].includes(key)?2048:500))throw Error("Enter valid "+key+".");
  if(["instagram","store","facebook"].includes(key)){let u;try{u=new URL(v.trim());}catch{throw Error("Enter a valid HTTPS link.");}if(u.protocol!=="https:"||!u.hostname.includes(".")||u.username||u.password)throw Error("Enter a valid HTTPS link.");out[key]=u.href;}
  else out[key]=v.trim();
 }
 // A public listing for Mundo Latino is not supported without separate consent.
 if(id==="mundo")out.listed=false;
 return out;
}
export function legacyRecord(id,data=null){
 const s=specs[id];if(!legacyIds.includes(id))throw Error("Unknown profile.");
 const content=data?normalizeLegacy(id,data):{...s.defaults};
 return {id:s.id,name:s.name,type:id==="mundo"&&content.complimentary?"complimentary":s.type,tapUrl:s.tapUrl,showcaseUrl:s.showcaseUrl,content,saved:!!data};
}
export async function readLegacy(db,id){
 if(!legacyIds.includes(id))throw Error("Unknown profile.");
 const row=db&&await db.prepare("SELECT value FROM tap_settings WHERE key=?").bind("legacy_"+id).first();
 return legacyRecord(id,row?JSON.parse(row.value):null);
}
export async function legacyDirectory(db){return Promise.all(legacyIds.map(id=>readLegacy(db,id)));}

export function originalLegacyProfile(rec){
 const c=rec.content;
 if(rec.id==="founder")return normalizeProfile({name:"Brian Estevez",business:"Runi Designs",title:"Founder · Designer",bio:c.bio,address:"Columbus, Ohio",category:"Arts, design & creative services",saveContact:true,palette:{bg:"#151515",accent:"#d8f36a"},links:{call:"+16146703451",email:"brian@runidesigns.com",website:"https://runidesigns.com/",quote:"https://runidesigns.com/#quote",portfolio:"https://runidesigns.com/portfolio/",instagram:c.instagram,store:c.store},showcase:{enabled:c.listed,fields:["name","business","title","bio","address","category"],links:["email","website","quote","portfolio","instagram","store"],image:true,save:false}});
 return normalizeProfile({business:"Mundo Latino Multi Service",bio:c.bio,address:"5683 Karl Rd, Columbus, OH 43229",category:"Translation & interpretation",saveContact:true,palette:{bg:"#fbfaf8",accent:"#291644"},links:{call:"+16145513868",email:"mundolatinoohio@hotmail.com",custom:"https://www.google.com/maps/search/?api=1&query=5683+Karl+Rd+Columbus+OH+43229",instagram:"https://www.instagram.com/mundolatinoohio/",facebook:"https://www.facebook.com/mundolatinoservices"},customLabel:"Directions / Cómo llegar",showcase:{enabled:false}});
}
export const legacyImage=id=>id==="founder"?"/images/runi-mark.svg":"/images/mundo-latino-logo.png";
export async function fullLegacy(db,id){
 const old=await readLegacy(db,id),row=db&&await db.prepare("SELECT value FROM tap_settings WHERE key=?").bind("legacy_full_"+id).first();
 const full=row?JSON.parse(row.value):null,life=db?(await lifecycle(db,"legacy",id))?.state||"":"",showLife=db?(await lifecycle(db,"legacy-showcase",id))?.state||"":"";
 return {...old,lifecycle:life,showcaseLifecycle:showLife,profile:full?.profile||originalLegacyProfile(old),published:!!full,tapLayout:full?.tapLayout||(full?.tapPublished===true?"standard":id),showcaseLayout:full?.showcaseLayout||(full&&id==="founder"?"standard":id==="founder"?"founder":"standard"),extras:{headline:old.content.headline,translation:old.content.translation||"",share:true,...full?.extras},tapPublished:full?full.tapPublished!==false:false,approved:!["archived","deleted","restored"].includes(showLife)&&!["archived","deleted"].includes(life)&&(full?!!full.approved:id==="founder"&&old.content.listed),showcaseId:full?.showcaseId||null,showcaseUrl:id==="founder"?old.showcaseUrl:full?.showcaseId?"/showcase/"+full.showcaseId+"/":null,imageKey:full?.imageKey||null,useOriginalImage:full?full.useOriginalImage===true:true,type:id==="mundo"&&(full?full.complimentary:old.content.complimentary)?"complimentary":old.id==="mundo"?"legacy":old.type};
}
export async function fullLegacyDirectory(db){return Promise.all(legacyIds.map(id=>fullLegacy(db,id)));}
export function legacyPublicRecord(rec){return !["archived","deleted"].includes(rec.lifecycle)&&!["archived","deleted"].includes(rec.showcaseLifecycle)&&rec.published&&rec.approved?projection(rec.profile,true):null;}
