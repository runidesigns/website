import {normalizeProfile,projection} from "./runi-profile.mjs";
export function prepareAdminProfile(raw,previous,approved,reason,confirmed,internal=false,wasApproved=false,imageChanged=false){
 const next=normalizeProfile(raw);
 if(typeof approved!=="boolean")throw Error("Choose a Showcase publication setting.");
 if(approved&&!next.showcase.enabled)throw Error("Enable Showcase and select public fields before publishing.");
 if(approved&&!internal&&(!wasApproved||JSON.stringify(projection(previous||{},true))!==JSON.stringify(projection(next,true))||imageChanged&&next.showcase.image)&&(!confirmed||typeof reason!=="string"||reason.trim().length<3||reason.length>500))throw Error("Confirm customer permission and enter a reason for the public listing.");
 return next;
}
export function pngBytes(value){
 if(typeof value!=="string"||value.length>2000000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error("Choose a PNG or JPG image under the upload limit.");
 let bytes;try{bytes=Uint8Array.from(atob(value.slice(22)),c=>c.charCodeAt(0));}catch{throw Error("Invalid profile image.");}
 if(bytes.length<45||bytes.length>1500000||![137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)||String.fromCharCode(...bytes.slice(12,16))!=="IHDR")throw Error("Invalid PNG image.");
 const v=new DataView(bytes.buffer),w=v.getUint32(16),h=v.getUint32(20);
 if(w<1||h<1||w>640||h>640)throw Error("Image dimensions exceed the upload limit.");
 return bytes;
}
export async function replaceImage(env,old,raw){
 if(!raw||raw.mode==="keep")return old||null;
 if(raw.mode==="remove")return null;
 if(raw.mode!=="replace"||!env.QUOTE_UPLOADS)throw Error("Profile image storage is unavailable.");
 const bytes=pngBytes(raw.data),key="profile-images/admin/"+crypto.randomUUID()+".png";
 await env.QUOTE_UPLOADS.put(key,bytes,{httpMetadata:{contentType:"image/png"}});
 return key;
}

export function legacyTapChange(previous,next,image){const tap=p=>{const {showcase,...rest}=p;return rest;};return JSON.stringify(tap(previous))!==JSON.stringify(tap(next))||["replace","remove"].includes(image?.mode);}
