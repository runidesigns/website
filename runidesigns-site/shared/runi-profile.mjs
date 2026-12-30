import {directUrl,policy} from "./runi-tap.mjs";
export const fields={name:"Personal name",title:"Job title",business:"Business name",bio:"Description",address:"Business address",hours:"Business hours",category:"Business category"};
export const businessCategories=Object.freeze(["Arts, design & creative services","Automotive & transportation","Beauty & personal care","Construction & home services","Education & training","Entertainment & media","Events & weddings","Financial & insurance services","Food & beverage","Government & public services","Health & wellness","Hospitality & travel","Legal & professional services","Marketing & advertising","Nonprofit & community organizations","Photography & videography","Real estate","Retail & e-commerce","Technology & IT","Translation & interpretation","Other"]);
export function profileLinkCount(links,saveContact=true){return Object.entries(links||{}).filter(([key,value])=>!(saveContact&&["call","text"].includes(key))&&(typeof value==="string"?value.trim():!!value)).length;}
export function imagePlacement(raw){const n=(v,min,max,fallback)=>typeof v==="number"&&Number.isFinite(v)?Math.round(Math.min(max,Math.max(min,v))):fallback;return {scale:n(raw?.scale,50,180,100),x:n(raw?.x,-35,35,0),y:n(raw?.y,-35,35,0)};}
export const slots=[
["call","Call","tel"],["text","Text","tel"],["email","Email","email"],["whatsapp","WhatsApp","tel"],
["website","Website","url"],["services","Services","url"],["menu","Menu","url"],["portfolio","Portfolio","url"],["store","Store","url"],
["appointments","Book appointment","url"],["quote","Request a quote","url"],["payment","Payment","url"],["reviews","Reviews","url"],["custom","Custom link","url"],
["instagram","Instagram","url"],["facebook","Facebook","url"],["tiktok","TikTok","url"],["linkedin","LinkedIn","url"],["youtube","YouTube","url"],["x","X","url"],["snapchat","Snapchat","url"],["threads","Threads","url"],["pinterest","Pinterest","url"]];
export const defaultPalette={bg:"#18231e",ink:"#f7f5ef",accent:"#d8f36a",buttonInk:"#18231e"};
export const reserved=new Set(["admin","login","logout","support","examples","showcase","api","new","register","settings","mundo-latino","runi","runi-designs","brian-estevez","index","favicon","robots"]);
export function validSlug(s){return typeof s==="string"&&s.length>=3&&s.length<=48&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)&&!reserved.has(s);}
const clean=(s,max)=>typeof s==="string"?s.trim().slice(0,max):"";
const hex=s=>typeof s==="string"&&/^#[0-9a-f]{6}$/i.test(s);
function luminance(hex){const n=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*n[0]+.7152*n[1]+.0722*n[2];}
export function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function bestInk(bg){const choices=["#18231e","#ffffff","#000000"].map(ink=>({ink,ratio:contrast(bg,ink)}));return choices.find(c=>c.ink==="#18231e"&&c.ratio>=4.5)?.ink||choices.sort((a,b)=>b.ratio-a.ratio)[0].ink;}
function mix(a,b,t){return "#"+a.slice(1).match(/../g).map((x,i)=>Math.round(parseInt(x,16)*(1-t)+parseInt(b.slice(1).match(/../g)[i],16)*t).toString(16).padStart(2,"0")).join("");}
export function palettes(primary="#789b37",secondary="#18231e"){
  if(!hex(primary))primary="#789b37";if(!hex(secondary))secondary="#18231e";
  return [["Signature",mix(primary,"#ffffff",.91),primary],["Dark",mix(primary,"#000000",.82),mix(primary,"#ffffff",.4)],["Light","#f7f5ef",secondary],["Vibrant",primary,mix(primary,"#ffffff",.78)],["Secondary",mix(secondary,"#ffffff",.86),secondary]].map(([label,bg,accent])=>({label,bg,accent,ink:bestInk(bg),buttonInk:bestInk(accent)}));
}
export function normalizeProfile(raw){
  if(!raw||typeof raw!=="object")throw Error("Invalid digital profile.");
  const p={};for(const key of Object.keys(fields))p[key]=clean(raw[key],key==="bio"?500:key==="address"?180:100);
  if(!p.name&&!p.business)throw Error("Enter a personal or business name.");
  if(p.category&&!businessCategories.includes(p.category))throw Error("Choose a business category from the list.");
  p.saveContact=raw.saveContact!==false;
  p.imageMode=raw.imageMode==="photo"?"photo":"logo";
  p.imagePlacement=imagePlacement(raw.imagePlacement);
  p.palette=raw.palette&&hex(raw.palette.bg)&&hex(raw.palette.accent)?{bg:raw.palette.bg,accent:raw.palette.accent,ink:bestInk(raw.palette.bg),buttonInk:bestInk(raw.palette.accent)}:{...defaultPalette};
  p.links={};
  for(const [key,label,type] of slots){const value=clean(raw.links?.[key],2048);if(!value)continue;
    let href;
    if(type==="url")href=directUrl(value);
    else if(type==="email"){if(/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(value))href="mailto:"+value;}
    else if(/^\+?[0-9() .-]{7,26}$/.test(value)){const digits=value.replace(/\D/g,"");if(digits.length>=7&&digits.length<=15)href=key==="whatsapp"?"https://wa.me/"+digits:(key==="text"?"sms:":"tel:")+value.replace(/[() .-]/g,"");}
    if(!href)throw Error("Enter a valid "+label+" destination.");
    p.links[key]={value,href,label:key==="custom"?clean(raw.customLabel,40)||"More information":label};
  }
  if(profileLinkCount(p.links,p.saveContact)>policy.links)throw Error("Choose at most 12 profile links.");
  p.showcase={enabled:raw.showcase?.enabled===true,fields:[],links:[],image:false,save:false};
  if(p.showcase.enabled){p.showcase.fields=Object.keys(fields).filter(k=>Array.isArray(raw.showcase.fields)&&raw.showcase.fields.includes(k));p.showcase.links=Object.keys(p.links).filter(k=>Array.isArray(raw.showcase.links)&&raw.showcase.links.includes(k));p.showcase.image=raw.showcase.image===true;if(hex(raw.showcase.palette?.bg)&&hex(raw.showcase.palette?.accent)){const {bg,accent}=raw.showcase.palette;p.showcase.palette={bg,accent,ink:bestInk(bg),buttonInk:bestInk(accent)};}p.showcase.save=p.saveContact&&raw.showcase.save===true;if(p.saveContact&&!p.showcase.save)p.showcase.links=p.showcase.links.filter(k=>!["call","text"].includes(k));if(profileLinkCount(Object.fromEntries(p.showcase.links.map(k=>[k,p.links[k]])),p.showcase.save)>policy.links)throw Error("Choose at most 12 public Showcase links.");if(!(p.name&&p.showcase.fields.includes("name"))&&!(p.business&&p.showcase.fields.includes("business")))throw Error("Select a public display name for your showcase.");}
  return p;
}
export function projection(p,publicView=false){
  if(!publicView)return {...p,save:p.saveContact!==false,showImage:true};
  if(!p.showcase?.enabled)return null;
  const result={palette:p.showcase.palette||p.palette,imageMode:p.imageMode,imagePlacement:p.showcase.image?imagePlacement(p.imagePlacement):undefined,showImage:p.showcase.image,save:p.saveContact!==false&&p.showcase.save===true,links:{}};
  for(const k of p.showcase.fields)if(Object.hasOwn(fields,k))result[k]=p[k];
  for(const k of p.showcase.links)if(p.links[k]&&!(p.saveContact!==false&&!result.save&&["call","text"].includes(k)))result.links[k]=p.links[k];
  return result;
}
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function renderProfile(p,{image="",demo=false,saveUrl=""}={}){
  const c=p.palette||defaultPalette;const color=k=>hex(c[k])?c[k]:defaultPalette[k];
  const title=p.name||p.business||"Your name";const initial=title.split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
  const link=k=>{const l=p.links?.[k];return l?demo?'<span class="rt-link" data-edit-link="'+esc(k)+'">'+esc(l.label)+'</span>':'<a class="rt-link" href="'+esc(l.href)+'" rel="noopener noreferrer">'+esc(l.label)+'</a>':"";};
  const block=(keys,cls="")=>{const html=keys.map(link).join("");return html?'<div class="rt-links '+cls+'">'+html+'</div>':"";};
  const canSave=p.save!==false&&p.saveContact!==false;
  const saveLabel='<span class="rt-save-copy"><small>Keep my details handy</small><strong>Save My Contact</strong></span><span class="rt-save-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" focusable="false" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span>';
  const save=canSave?(demo?'<span class="rt-save">'+saveLabel+'</span>':saveUrl?'<a class="rt-save" href="'+esc(saveUrl)+'">'+saveLabel+'</a>':""):"";
  const placement=imagePlacement(p.imagePlacement);
  const imgStyle='--rt-image-scale:'+(placement.scale/100)+';--rt-image-x:'+placement.x+'%;--rt-image-y:'+placement.y+'%';
  return '<article class="rt-card" style="--rt-bg:'+color("bg")+';--rt-ink:'+color("ink")+';--rt-accent:'+color("accent")+';--rt-button-ink:'+color("buttonInk")+'"><div class="rt-avatar '+(p.imageMode==="photo"?"rt-photo":"")+'">'+(image&&p.showImage!==false?'<span class="rt-image-frame" style="'+imgStyle+'"><img alt="" src="'+esc(image)+'"></span>':esc(initial))+'</div><h1>'+esc(title)+'</h1>'+(p.title?'<p class="rt-title">'+esc(p.title)+'</p>':"")+(p.name&&p.business?'<p class="rt-business">'+esc(p.business)+'</p>':"")+(p.bio?'<p class="rt-bio">'+esc(p.bio)+'</p>':"")+save+block(canSave?["email","whatsapp"]:["call","text","email","whatsapp"],"rt-quick")+block(["website","services","menu","portfolio","store","appointments","quote","payment","reviews","custom"])+(p.address?'<p class="rt-meta">'+esc(p.address)+'</p>':"")+(p.hours?'<p class="rt-meta">'+esc(p.hours)+'</p>':"")+block(["instagram","facebook","tiktok","linkedin","youtube","x","snapchat","threads","pinterest"],"rt-social")+'<footer class="rt-footer"><span>Powered by</span><strong>runitap.</strong><small>A RUNI DESIGNS EXPERIENCE</small></footer></article>';
}
export function vcard(p){
  const v=s=>String(s||"").replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
  const phones=[...new Map(["call","text"].map(k=>p.links?.[k]?.value).filter(Boolean).map(phone=>[phone.replace(/\D/g,""),phone])).values()];
  return ["BEGIN:VCARD","VERSION:3.0","FN:"+v(p.name||p.business||"Contact"),...(p.business?["ORG:"+v(p.business)]:[]),...(p.title?["TITLE:"+v(p.title)]:[]),...phones.map(phone=>"TEL;TYPE=CELL:"+v(phone)),...(p.links?.email?["EMAIL:"+v(p.links.email.value)]:[]),...(p.links?.website?["URL:"+v(p.links.website.href)]:[]),...(p.address?["ADR:;;"+v(p.address)+";;;;"]:[]),"END:VCARD"].join("\r\n")+"\r\n";
}

// Directory previews are derived exclusively from the public projection.
// Never return actual link destinations, contact values, or the NFC slug.
export function showcaseThumbnail(p){
  const c=p.palette||defaultPalette;
  const palette=hex(c.bg)&&hex(c.accent)?{bg:c.bg,accent:c.accent,ink:bestInk(c.bg),buttonInk:bestInk(c.accent)}:{...defaultPalette};
  const labels=[];
  if(p.save===true)labels.push({label:"Save My Contact",primary:true});
  const keys=[...(p.save===true?["email","whatsapp"]:["call","text","email","whatsapp"]),"website","services","menu","portfolio","store","appointments","quote","payment","reviews","custom","instagram","facebook","tiktok","linkedin","youtube","x","snapchat","threads","pinterest"];
  for(const key of keys){if(p.links?.[key])labels.push({label:clean(p.links[key].label,40)});}
  return {name:p.name||p.business||"",subtitle:p.title||(p.name&&p.business?p.business:"")||p.category||"",palette,imageMode:p.imageMode==="photo"?"photo":"logo",imagePlacement:p.showImage?imagePlacement(p.imagePlacement):imagePlacement(),actions:labels.slice(0,4),more:Math.max(0,labels.length-4)};
}
export function renderShowcaseThumbnail(p,image=""){
  const c=p.palette||defaultPalette,color=k=>hex(c[k])?c[k]:defaultPalette[k],position=imagePlacement(p.imagePlacement);
  const initials=String(p.name||"").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
  const avatar=image?'<span class="showcase-avatar-frame" style="--thumb-scale:'+(position.scale/100)+';--thumb-x:'+position.x+'%;--thumb-y:'+position.y+'%"><img src="'+esc(image)+'" alt="" loading="lazy" decoding="async"></span>':esc(initials);
  const buttons=(Array.isArray(p.actions)?p.actions:[]).slice(0,4).map(a=>'<span class="showcase-mini-action'+(a.primary?' showcase-mini-primary':'')+'">'+esc(a.label)+'<span aria-hidden="true">'+(a.primary?'+':'↗')+'</span></span>').join("");
  const more=Number.isInteger(p.more)&&p.more>0?'<span class="showcase-mini-more">+'+p.more+' <span>more</span></span>':"";
  return '<div class="showcase-mini" style="--thumb-bg:'+color("bg")+';--thumb-ink:'+color("ink")+';--thumb-accent:'+color("accent")+';--thumb-button-ink:'+color("buttonInk")+'"><span class="showcase-avatar'+(p.imageMode==="photo"?' showcase-photo':'')+'">'+avatar+'</span><strong class="showcase-mini-name">'+esc(p.name)+'</strong>'+(p.subtitle?'<span class="showcase-mini-subtitle">'+esc(p.subtitle)+'</span>':"")+'<div class="showcase-mini-actions">'+buttons+more+'</div><span class="showcase-mini-brand">runitap.</span></div>';
}
