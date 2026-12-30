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
