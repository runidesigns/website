import {renderLegacyBody,legacyDocument,legacyTemplate} from "../../shared/runi-legacy-render.mjs";
import {fields,slots,renderProfile,projection,normalizeProfile,businessCategories} from "../../shared/runi-profile.mjs";
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const add=(root,...children)=>{children.filter(Boolean).forEach(c=>root.append(c));return root;};
const section=(root,title)=>{const s=node("section",null,"portal-section");add(s,node("h2",title));root.append(s);return s;};
const panel=(root)=>{const p=node("div",null,"portal-panel");root.append(p);return p;};
const input=(label,kind="text",value="")=>{const l=node("label",label),i=node(kind==="textarea"?"textarea":"input");if(kind!=="textarea")i.type=kind;i.value=value;l.append(i);return [l,i];};
const select=(label,opts,current)=>{const l=node("label",label),s=node("select");for(const [v,t] of opts){const o=node("option",t);o.value=v;s.append(o);}s.value=current;l.append(s);return [l,s];};
const checkbox=(label,value)=>{const l=node("label",null,"portal-check"),i=node("input");i.type="checkbox";i.checked=!!value;l.append(i,node("span",label));return [l,i];};
const usd=n=>"$"+(Number(n||0)/100).toFixed(2);
export function startPortal(){
 const root=$("runi-portal"),main=$("portal-main"),status=$("portal-status"),admin=root.dataset.role==="admin",endpoint="/api/tap/"+(admin?"admin":"customer");
 let token="",widget=null,state;
 const adminViews={overview:["Overview","Your business at a glance."],orders:["Orders","Review requests, artwork and production progress."],customers:["Customers","Find customers by verified order email."],profiles:["Digital profiles","Manage membership visibility, content and Showcase permissions."],showcase:["Showcase","Manage public listings separately from permanent NFC pages."],billing:["Billing","Review recorded order amounts and membership billing status."],requests:["Requests","Manage profile updates, redesigns and support."],settings:["Settings","Configure membership policies and reminder preferences."],notifications:["Notifications","Review scheduled membership notifications."],trash:["Recently deleted","Recover accidentally deleted records within seven business days."]};
 const customerViews={overview:["Overview","Your cards, profiles and membership at a glance."],orders:["My orders","Follow your order from design review to fulfillment."],approvals:["Design approvals","Review both sides of your card before approving production."],profiles:["My digital profiles","View your NFC profiles and included updates."],reorders:["Reorder cards","Request identical copies of an approved design."],billing:["Billing & membership","Manage membership status and payment options."],privacy:["Showcase privacy","Choose what information is shared in the public directory."],support:["Requests & support","Ask for a profile update, a redesigned card or help."]};
 const views=admin?adminViews:customerViews,workspaceNav=!!$("admin-nav");
 const filterState={};
 const activeView=()=>Object.hasOwn(views,location.hash.slice(1))?location.hash.slice(1):"overview";
 function viewSection(key,title){const s=section(main,title);if(workspaceNav)s.dataset.adminView=key;return s;}
 function navigate(){if(!workspaceNav)return;const key=activeView();$("admin-title").textContent=views[key][0];$("admin-description").textContent=views[key][1];for(const s of main.querySelectorAll("[data-admin-view]"))s.hidden=s.dataset.adminView!==key;for(const a of $("admin-nav").querySelectorAll("[data-view]")){if(a.dataset.view===key)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");}}
 if(workspaceNav){window.addEventListener("hashchange",()=>{navigate();window.scrollTo(0,0);});$("admin-refresh").addEventListener("click",()=>load());navigate();}
 const chip=value=>{const c=node("span",String(value||"unknown").replaceAll("_"," "),"admin-chip");c.dataset.status=value;return c;};
 const date=value=>value?new Date(value).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"—";
 function filter(s,key,items,options=[]){if(!admin)return;const bar=node("div",null,"admin-toolbar"),[sl,search]=input("Search","search",filterState[key]?.search||"");search.placeholder="Search records";const [fl,f]=select("Status",[["","All statuses"],...options],filterState[key]?.status||"");const result=node("span","","admin-result-count");add(bar,sl,options.length?fl:null,result);s.insertBefore(bar,s.children[1]||null);function apply(){const q=search.value.trim().toLowerCase(),v=options.length?f.value:"";filterState[key]={search:search.value,status:v};let count=0;for(const x of items){const show=(!q||x.search.toLowerCase().includes(q))&&(!v||x.status===v);x.el.hidden=!show;if(show)count++;}result.textContent=count+" of "+items.length+" records";}search.addEventListener("input",apply);f.addEventListener("change",apply);apply();}
 function meta(root,pairs){const g=node("div",null,"admin-order-meta");for(const [label,value] of pairs){const x=node("div");add(x,node("span",label),node("strong",value??"—"));g.append(x);}root.append(g);}
 function table(root,headers,rows){const wrap=node("div",null,"admin-table-wrap"),t=node("table",null,"admin-table"),head=node("thead"),tr=node("tr");for(const h of headers){const th=node("th",h);th.scope="col";tr.append(th);}head.append(tr);t.append(head);const body=node("tbody");for(const row of rows){const r=node("tr");for(const val of row){const td=node("td");if(val instanceof Node)td.append(val);else td.textContent=String(val??"—");r.append(td);}body.append(r);}t.append(body);wrap.append(t);root.append(wrap);}
 function quoteDetails(id,root){const d=node("details"),content=node("div",null,"admin-detail");content.textContent="Open to load customer specifications.";add(d,node("summary","Customer details and design specifications"),content);let loaded=false;d.addEventListener("toggle",async()=>{if(!d.open||loaded)return;content.textContent="Loading…";try{const r=await fetch(endpoint+"?action=quote&id="+encodeURIComponent(id),{cache:"no-store",headers:{"X-Requested-With":"XMLHttpRequest"}});const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||"Quote unavailable.");const q=j.quote;content.textContent=[q.name,q.email,q.phone,q.deadline?"Needed by: "+q.deadline:"",q.message,q.artworkName?"Artwork: "+q.artworkName:"No original logo uploaded."].filter(Boolean).join("\n");loaded=true;}catch(e){content.textContent=e.message||"Quote unavailable.";}});root.append(d);}
 function challenge(){if(admin)return;const human=$("portal-human");human.hidden=false;const render=()=>{if(!window.turnstile||widget!==null||!root.dataset.sitekey)return false;widget=window.turnstile.render("#portal-turnstile",{sitekey:root.dataset.sitekey,action:"portal-request",callback:t=>token=t,"expired-callback":()=>token="","error-callback":()=>token=""});return true;};if(!render()){let tries=0;const timer=setInterval(()=>{if(render()||++tries>40)clearInterval(timer);},250);}}
 async function call(payload){if(!admin&&!token){status.textContent="Complete human verification before submitting."; $("portal-human").scrollIntoView({behavior:"smooth"});return;}try{status.textContent="Saving…";const r=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json","X-Requested-With":"XMLHttpRequest"},body:JSON.stringify({...payload,token})});let j;try{j=await r.json();}catch{throw Error(r.status===401||r.status===403?"Your session may have expired. Reload and sign in before retrying.":"The server did not return a valid response. Refresh the record before retrying.");}if(!r.ok||!j.ok)throw Error(j.error||"Request failed.");if(j.url&&/^https:\/\/(checkout|billing)\.stripe\.com\//.test(j.url)){location.assign(j.url);return;}await load(payload.action==="lifecycle"?({archive:"Archived.",delete:"Moved to Recently deleted.",restore:"Restored."}[payload.operation]||"Saved."):"Saved.");return true;}catch(e){status.textContent=e.message||"Request failed.";return false;}finally{if(!admin){token="";if(widget!==null)window.turnstile?.reset(widget);}}}
 function button(label,fn){const b=node("button",label,"tap-btn outline");b.type="button";b.addEventListener("click",async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}finally{b.disabled=false;}});return b;}
 function link(label,href){const a=node("a",label,"tap-btn outline");a.href=href;a.target="_blank";a.rel="noopener noreferrer";return a;}
 function proof(id,kind){const p=node("div",null,"portal-proof");for(const side of ["front","back"]){const img=node("img");img.src=endpoint+"?action="+kind+"&id="+encodeURIComponent(id)+"&side="+side;img.alt=side+" of card design";img.loading="lazy";if(admin){const fig=node("figure"),caption=node("figcaption",side==="front"?"Front engraving":"Back engraving"),download=node("a","Download PNG","tap-btn outline");download.href=img.src;download.download="card-"+side+".png";add(fig,img,caption,link("View full size",img.src),download);p.append(fig);}else p.append(img);}return p;}
 function fullEditor(p,isLegacy=false,publicMode=false){
 const content=isLegacy?p.profile:p.content;
 const d=node("details",null,"visual-editor");d.append(node("summary",publicMode?"Edit Showcase visually":"Edit Tap visually"));
 if(!content){d.append(node("p","No retained content."));return d;}
 const template=isLegacy?legacyTemplate(p,publicMode):"standard",extras=isLegacy?structuredClone(p.extras):{};
 const draft={...structuredClone(content),links:Object.fromEntries(Object.entries(content.links||{}).map(([k,v])=>[k,v.value])),customLabel:content.links?.custom?.label||""};
 draft.showcase={enabled:false,fields:[],links:[],image:false,save:false,...draft.showcase};
 let approved=isLegacy?!!p.approved:!!p.showcaseApproved,complimentary=p.type==="complimentary",image={mode:"keep"},processing=false,selected="",dirty=false,templateConfirmed=false,authorization="",confirmed=false;
 const original=isLegacy?(p.hasImage?endpoint+"?action=profile-image&legacy="+encodeURIComponent(p.id):p.originalImage||""):(p.hasImage?endpoint+"?action=profile-image&id="+encodeURIComponent(p.slug):"");
 let imageSrc=original;
 const form=node("div",null,"ve-form"),toolbar=node("div",null,"ve-toolbar"),workspace=node("div",null,"ve-workspace"),stage=node("div",null,"ve-stage"),preview=node("div",null,"ve-preview"),tools=node("div",null,"ve-tools"),inspector=node("div",null,"ve-inspector"),saveArea=node("div",null,"ve-save"),notice=node("p","","ve-notice");
 const actionName=publicMode?"Showcase":"Tap";if(template!=="standard"){form.classList.add("ve-custom-layout");}
 add(form,toolbar,workspace,saveArea);add(workspace,stage,tools);add(stage,node("p",publicMode?"PUBLIC CARD · LIVE DRAFT":"NFC CARD · LIVE DRAFT","ve-kicker"),preview);tools.append(inspector);d.append(form);
 const tabButtons={};
 for(const [key,label] of [["theme","Theme"],["image","Logo / photo"],["contact","Contact"],["settings","Settings"]]){const btn=button(label,()=>open(key));tabButtons[key]=btn;toolbar.append(btn);}
 const fieldsByKey=Object.fromEntries(Object.entries(fields)),slotByKey=Object.fromEntries(slots.map(([k,label,type])=>[k,{label,type}]));
 const has=k=>k in fieldsByKey?!!String(draft[k]||"").trim():!!String(draft.links[k]||"").trim();
 const included=k=>!publicMode||draft.showcase[k in fieldsByKey?"fields":"links"].includes(k);
 function include(k){if(!publicMode)return;const a=draft.showcase[k in fieldsByKey?"fields":"links"];if(!a.includes(k))a.push(k);}
 function remove(k){
  if(publicMode){const key=k in fieldsByKey?"fields":"links";draft.showcase[key]=draft.showcase[key].filter(x=>x!==k);}
  else{if(k in fieldsByKey)draft[k]="";else delete draft.links[k];const key=k in fieldsByKey?"fields":"links";draft.showcase[key]=draft.showcase[key].filter(x=>x!==k);}
  changed();open("");
 }
 function normalized(){return normalizeProfile(draft);}
 function publicPreview(){
  const base=normalizeProfile({...draft,showcase:{enabled:false}});
  const chosen=draft.showcase.fields.filter(k=>has(k)),nameSelected=chosen.includes("name")&&base.name||chosen.includes("business")&&base.business;
  const temporary=normalizeProfile({...draft,showcase:{...draft.showcase,enabled:true,fields:nameSelected?chosen:[...chosen,base.name?"name":"business"]}});
  if(!nameSelected)temporary.showcase.fields=chosen;
  return projection(temporary,true);
 }
 function currentView(){return publicMode?publicPreview():projection(normalizeProfile({...draft,showcase:{enabled:false}}));}
 function activate(el,key,label){
  if(!el)return;el.dataset.veEdit=key;el.tabIndex=0;el.setAttribute("role","button");el.setAttribute("aria-label","Edit "+label);el.title="Edit "+label;el.classList.toggle("ve-selected",selected===key);
  el.addEventListener("click",e=>{e.preventDefault();open(key);if(window.matchMedia("(max-width:700px)").matches)tools.scrollIntoView({block:"start",behavior:"smooth"});});
  el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open(key);inspector.querySelector("input,select,textarea,button")?.focus();}});
 }
 function drawCustom(v){
  const frame=node("iframe",null,"ve-legacy-frame");frame.title="Editable original "+actionName+" design";frame.setAttribute("sandbox","allow-same-origin");frame.style.width="100%";frame.style.height="720px";
  const opts=publicMode?{headline:v.bio?extras.headline:"",share:false}:extras;
  frame.srcdoc=legacyDocument(template,renderLegacyBody(template,v,{...opts,demo:true,publicView:publicMode,image:v.showImage===false?"":imageSrc}),{demo:true});
  frame.addEventListener("load",()=>{const doc=frame.contentDocument;if(!doc)return;const resize=()=>{if(frame.isConnected)frame.style.height=Math.max(320,doc.body.scrollHeight,doc.documentElement.scrollHeight>frame.clientHeight?doc.documentElement.scrollHeight:0)+"px";};for(const el of doc.querySelectorAll("[data-legacy-edit]")){const key=el.dataset.legacyEdit;el.addEventListener("click",e=>{e.preventDefault();open(key);});el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open(key);inspector.querySelector("input,textarea,select")?.focus();}});}for(const a of doc.querySelectorAll("a"))a.addEventListener("click",e=>e.preventDefault());resize();for(const img of doc.images)img.addEventListener("load",resize,{once:true});});
  preview.replaceChildren(frame);
 }
 function draw(){
  try{
   const v=currentView();if(template!=="standard"){drawCustom(v);}else{preview.innerHTML=renderProfile(v,{demo:true,image:v.showImage===false?"":imageSrc});
   activate(preview.querySelector(".rt-avatar"),"image","image");
   activate(preview.querySelector("h1"),v.name?"name":v.business?"business":"name","display name");
   for(const [sel,key] of [[".rt-title","title"],[".rt-business","business"],[".rt-bio","bio"],[".rt-save","contact"]])activate(preview.querySelector(sel),key,fieldsByKey[key]||"contact card");
   const meta=[...(v.address?["address"]:[]),...(v.hours?["hours"]:[])];preview.querySelectorAll(".rt-meta").forEach((el,i)=>activate(el,meta[i],fieldsByKey[meta[i]]));
   for(const el of preview.querySelectorAll("[data-edit-link]"))activate(el,el.dataset.editLink,slotByKey[el.dataset.editLink]?.label||"link");}
   if(publicMode&&!draft.showcase.enabled)preview.prepend(node("div","Private draft — enable in Settings to publish.","ve-private"));
   // Phone numbers stored only in the vCard are intentionally not rendered as visible buttons.
   notice.textContent="";
  }catch(e){notice.textContent=e.message||"Review the profile fields.";}
  for(const [key,btn] of Object.entries(tabButtons))btn.setAttribute("aria-pressed",String(selected===key));
  refreshSave();
 }
 function changed(){dirty=true;draw();}
 function addPicker(root){
  const available=[...Object.entries(fieldsByKey),...slots.map(([k,l])=>[k,l])].filter(([k])=>!has(k)||!included(k));
  if(!available.length)return;
  const [l,choice]=select("Add information or link",[["","Choose a field…"],...available],"");
  const addBtn=button("Add field",()=>{if(!choice.value)return;open(choice.value);});
  const group=node("div",null,"ve-add");add(group,l,addBtn);root.append(group);
 }
 function line(root,label,kind,value,fn){
  const [l,i]=input(label,kind,value??"");i.addEventListener("input",()=>fn(i.value));root.append(l);return i;
 }
 function toggle(root,label,value,fn){const [l,i]=checkbox(label,value);i.addEventListener("change",()=>fn(i.checked));root.append(l);return i;}
 function range(root,label,value,min,max,fn){const l=node("label"),r=node("div",null,"ve-range-label"),out=node("span",String(value)),i=node("input");i.type="range";i.min=String(min);i.max=String(max);i.value=String(value);add(r,node("span",label),out);add(l,r,i);i.addEventListener("input",()=>{out.textContent=i.value;fn(Number(i.value));});root.append(l);}
 function colors(root){
  if(publicMode)toggle(root,"Use separate Showcase colors",!!draft.showcase.palette,v=>{if(v)draft.showcase.palette={bg:draft.palette.bg,accent:draft.palette.accent};else delete draft.showcase.palette;changed();open("theme");});
  const pal=publicMode?draft.showcase.palette:draft.palette;
  if(!pal){root.append(node("p","Showcase currently follows the Tap theme."));return;}
  const swatches=node("div",null,"ve-swatches");for(const [label,bg,accent] of [["Runi dark","#18231e","#d8f36a"],["Light","#f7f5ef","#789b37"],["Midnight","#151515","#ffffff"],["Plum","#291644","#f3c7ef"],["Ocean","#153b4b","#9de6ed"]]){
   const b=button(label,()=>{pal.bg=bg;pal.accent=accent;changed();open("theme");});b.style.setProperty("--swatch-bg",bg);b.style.setProperty("--swatch-accent",accent);swatches.append(b);
  }root.append(swatches);
  const row=node("div",null,"ve-colors");line(row,"Background","color",pal.bg,v=>{pal.bg=v;changed();});line(row,"Accent","color",pal.accent,v=>{pal.accent=v;changed();});root.append(row);
  root.append(node("p","Readable text colors are chosen automatically."));
 }
 function imageControls(root){
  if(publicMode){toggle(root,"Show image publicly",draft.showcase.image,v=>{draft.showcase.image=v;changed();});root.append(node("p","Replacing or repositioning the image also changes the Tap card."));}
  const [ml,mode]=select("Image style",[["logo","Logo"],["photo","Photo"]],draft.imageMode);mode.addEventListener("change",()=>{draft.imageMode=mode.value;changed();});root.append(ml);
  const [fl,file]=input("Replace image (PNG or JPG)","file");file.accept="image/png,image/jpeg";root.append(fl);
  const feedback=node("p","");root.append(feedback);
  file.addEventListener("change",async()=>{const chosen=file.files?.[0];if(!chosen)return;processing=true;feedback.textContent="Preparing image…";refreshSave();try{if(!["image/png","image/jpeg"].includes(chosen.type)||chosen.size>10000000)throw Error("Choose a PNG or JPG under 10 MB.");const bitmap=await createImageBitmap(chosen);const ratio=Math.min(1,600/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const data=canvas.toDataURL("image/png");if(data.length>2000000)throw Error("Image too large after conversion.");image={mode:"replace",data};imageSrc=data;changed();feedback.textContent="Replacement ready.";}catch(e){feedback.textContent=e.message;}finally{processing=false;file.value="";refreshSave();}});
  range(root,"Size (%)",draft.imagePlacement?.scale??100,50,180,v=>{draft.imagePlacement={...draft.imagePlacement,scale:v};changed();});
  range(root,"Left / right",draft.imagePlacement?.x??0,-35,35,v=>{draft.imagePlacement={...draft.imagePlacement,x:v};changed();});
  range(root,"Up / down",draft.imagePlacement?.y??0,-35,35,v=>{draft.imagePlacement={...draft.imagePlacement,y:v};changed();});
  add(root,button("Reset position",()=>{draft.imagePlacement={scale:100,x:0,y:0};changed();open("image");}),button("Remove image",()=>{if(publicMode){draft.showcase.image=false;}else{image={mode:"remove"};imageSrc="";}changed();open("image");}),button("Restore saved image",()=>{image={mode:"keep"};imageSrc=original;changed();open("image");}));
 }
 function contactControls(root){
  toggle(root,publicMode?"Allow Save My Contact on Showcase":"Include Save My Contact",publicMode?draft.showcase.save:draft.saveContact!==false,v=>{if(publicMode){if(v&&draft.saveContact===false){notice.textContent="Enable Save My Contact in Digital profiles first.";open("contact");return;}draft.showcase.save=v;if(!v&&draft.saveContact!==false)draft.showcase.links=draft.showcase.links.filter(k=>!["call","text"].includes(k));}else{draft.saveContact=v;if(!v)draft.showcase.save=false;}changed();});
  root.append(node("p",publicMode?"Select only contact details the customer has authorized for public use.":"Phone numbers may be stored in the downloadable contact card rather than displayed as buttons."));
  for(const k of ["call","text","email","whatsapp"]){const btn=button((slotByKey[k].label)+(has(k)?" · "+draft.links[k]:" · Add"),()=>open(k));btn.classList.add("ve-contact-field");root.append(btn);}
 }
 function settingsControls(root){
  if(has("category")&&included("category"))root.append(button("Business category · "+draft.category,()=>open("category")));
  if(publicMode){
   toggle(root,"Enable Showcase participation",draft.showcase.enabled,v=>{draft.showcase.enabled=v;if(!v)approved=false;changed();open("settings");});
   toggle(root,"Approve and publish listing",approved,v=>{approved=v;if(v)draft.showcase.enabled=true;changed();open("settings");});
   root.append(node("p",isLegacy?"Existing custom card · no active paid membership required.":"Connect listings appear publicly only when the profile is eligible and active."));
   root.append(node("p","Use Add field to select public information. Removing a field here hides it only from Showcase."));
  }else{
   if(isLegacy&&p.id==="mundo")toggle(root,"Complimentary profile (no recurring fee)",complimentary,v=>{complimentary=v;changed();});
   root.append(node("p","The permanent NFC address and account ownership cannot be changed here."));
   const publicLink=node("a","Manage public Showcase ↗","tap-btn outline");publicLink.href="#showcase";root.append(publicLink);
  }
 }
 function open(key){
  selected=key;inspector.replaceChildren();draw();
  if(!key){add(inspector,node("h3","Edit this card"),node("p","Click a field, logo or button on the card to edit it. Add missing information below."));if(template!=="standard"&&!publicMode){inspector.append(button("Headline",()=>open("headline")));if(template==="mundo")inspector.append(button("English description",()=>open("translation")));if(template==="founder")inspector.append(button("Share Card",()=>open("share")));}addPicker(inspector);return;}
  add(inspector,node("h3",key==="theme"?"Theme":key==="image"?"Logo or photo":key==="contact"?"Contact card":key==="settings"?"Card settings":fieldsByKey[key]||slotByKey[key]?.label||"Edit field"),button("← All tools",()=>open("")));
  if(key==="headline"||key==="translation"){line(inspector,key==="headline"?"Headline":"English description",key==="translation"?"textarea":"text",extras[key],v=>{extras[key]=v;changed();});}else if(key==="share"){toggle(inspector,"Show Share Card",extras.share,v=>{extras.share=v;changed();});}else if(key==="theme")colors(inspector);else if(key==="image")imageControls(inspector);else if(key==="contact")contactControls(inspector);else if(key==="settings")settingsControls(inspector);
  else{
   const isField=key in fieldsByKey;const update=v=>{if(isField)draft[key]=v;else draft.links[key]=v;if(v.trim())include(key);changed();};
   if(publicMode){inspector.append(node("p","Editing a value updates the shared Tap information as well. Remove from Showcase to hide it publicly without deleting it."));if(["call","text"].includes(key)&&draft.saveContact!==false&&!draft.showcase.save)inspector.append(node("p","This phone number is only visible in the public contact download when public Save My Contact is enabled."));}
   if(key==="category"){const [l,i]=select("Business category",[["","Choose category"],...businessCategories.map(c=>[c,c])],draft.category||"");i.addEventListener("change",()=>update(i.value));inspector.append(l);}
   else line(inspector,isField?fieldsByKey[key]:slotByKey[key].label,isField?(key==="bio"?"textarea":"text"):slotByKey[key].type==="url"?"url":slotByKey[key].type==="email"?"email":"tel",isField?draft[key]:draft.links[key],update);
   if(key==="custom")line(inspector,"Button label","text",draft.customLabel,v=>{draft.customLabel=v;changed();});
   if(publicMode&&has(key)&&!included(key))inspector.append(button("Show on Showcase",()=>{include(key);changed();open(key);}));
   inspector.append(button(publicMode?"Remove from Showcase":"Remove field",()=>remove(key)));
  }
  addPicker(inspector);
 }
 const conversion=node("div",null,"ve-confirm"),consent=node("div",null,"ve-confirm"),saveBtn=button("Save "+actionName+" changes",async()=>{
  if(processing)return;
  let next;try{next=normalized();}catch(e){notice.textContent=e.message;return;}
  if(needsTemplate(next)&&!templateConfirmed){notice.textContent="Confirm the editable template below before saving.";return;}
  if(needsConsent(next)&&(!confirmed||authorization.trim().length<3)){notice.textContent="Record customer authorization below before publishing.";return;}
  const ok=await call({action:isLegacy?"legacy-full":"profile",...(isLegacy?{id:p.id,complimentary,confirmTemplate:templateConfirmed}:{slug:p.slug}),profile:draft,extras,approved,confirmed,reason:authorization,image});
  if(ok===false)notice.textContent=status.textContent;
 });
 saveBtn.classList.add("ve-primary");
 const strip=node("div",null,"ve-save-strip"),dirtyLabel=node("span","No unsaved changes","ve-kicker");
 add(strip,dirtyLabel,button("Discard changes",()=>{if(dirty&&!window.confirm("Discard unsaved card edits?"))return;const replacement=fullEditor(p,isLegacy,publicMode);d.replaceWith(replacement);replacement.open=true;}),saveBtn);
 add(saveArea,conversion,consent,notice,strip);
 toggle(conversion,"I reviewed the updated Tap layout and approve replacing the older custom design at its existing NFC URL.",false,v=>{templateConfirmed=v;refreshSave();});
 conversion.prepend(node("p","The original custom card will be replaced by this editable template only when you confirm."));
 line(consent,"Customer authorization / reason","textarea","",v=>{authorization=v;});
 toggle(consent,"I confirm the customer authorized this public information and image.",false,v=>{confirmed=v;});
 function needsTemplate(){return false;}
 function needsConsent(next){return approved&&!(isLegacy&&p.id==="founder")&&(!(isLegacy?p.approved:p.showcaseApproved)||JSON.stringify(projection(content,true))!==JSON.stringify(projection(next,true))||image.mode==="replace"&&next.showcase.image);}
 function refreshSave(){let next;try{next=normalized();}catch{}conversion.hidden=!next||!needsTemplate(next);consent.hidden=!next||!needsConsent(next);dirtyLabel.textContent=processing?"Preparing image…":dirty?"Unsaved changes":"No unsaved changes";saveBtn.disabled=processing||!dirty;}
 d.addEventListener("toggle",()=>{if(d.open&&!preview.children.length)open("");});
 return d;
 }
 function lifecycleButton(kind,id,operation,description){
  const label=operation==="restore"?"Restore":operation==="archive"?"Archive":"Delete",type=kind.includes("showcase")?"Showcase":kind==="order"?"order":"profile";
  const b=button(label+" "+type,()=>openLifecycleDialog({kind,id,operation,description,label,type,trigger:b}));b.classList.add("admin-lifecycle");if(operation==="delete")b.style.color="#a12e28";return b;
 }
 function openLifecycleDialog({kind,id,operation,description,label,type,trigger}){
  if(root.querySelector(".lifecycle-dialog"))return;
  const dialog=node("dialog",null,"lifecycle-dialog"),body=node("div",null,"lifecycle-dialog-body"),heading=node("h2",label+" "+type+"?"),step=node("p","Step 1 of 2 · Review action","lifecycle-step"),detail=node("p",description,"lifecycle-description"),reference=node("p","Record: "+id,"lifecycle-reference"),actions=node("div",null,"lifecycle-actions"),error=node("p","","lifecycle-error");
  heading.id="lifecycle-heading";dialog.setAttribute("aria-labelledby",heading.id);error.setAttribute("role","alert");error.setAttribute("aria-live","assertive");
  let saving=false;
  function dismiss(){if(!saving)dialog.close();}
  dialog.addEventListener("cancel",e=>{if(saving)e.preventDefault();});
  dialog.addEventListener("close",()=>{dialog.remove();if(trigger.isConnected)trigger.focus();});
  const cancel=()=>button("Cancel",dismiss);
  const continueBtn=button("Continue to verification",verify);
  continueBtn.classList.add("lifecycle-primary");add(actions,cancel(),continueBtn);
  add(body,step,heading,detail,reference,error,actions);dialog.append(body);root.append(dialog);
  function verify(){
   step.textContent="Step 2 of 2 · Confirm action";
   detail.textContent=operation==="delete"?"This record moves to Recently deleted for seven business days. Enter your reason and type DELETE to confirm.":"Enter your reason and type "+operation.toUpperCase()+" to confirm.";
   const [reasonLabel,reason]=input("Reason","textarea"),[confirmLabel,entry]=input("Type "+operation.toUpperCase()+" to confirm");
   reason.maxLength=500;reason.required=true;entry.autocomplete="off";entry.spellcheck=false;entry.required=true;
   const submit=button(label+" "+type,async()=>{
    if(saving)return;
    if(!reason.value.trim()||entry.value.trim()!==operation.toUpperCase()){error.textContent="Enter a reason and type "+operation.toUpperCase()+" exactly.";return;}
    saving=true;error.textContent="";submit.textContent="Saving…";for(const control of body.querySelectorAll("button,input,textarea"))control.disabled=true;
    try{
     const ok=await call({action:"lifecycle",kind,id,operation,confirmed:true,confirmation:operation.toUpperCase()+" "+id,reason:reason.value.trim()});
     if(ok===true){saving=false;dialog.close();return;}
     error.textContent=status.textContent||"The action failed. No success was confirmed.";
    }catch(e){error.textContent=e.message||"The action failed. Refresh to check the record before retrying.";}
    finally{saving=false;if(dialog.isConnected){for(const control of body.querySelectorAll("button,input,textarea"))control.disabled=false;submit.textContent=label+" "+type;}}
   });
   submit.classList.add("lifecycle-primary");if(operation==="delete")submit.classList.add("lifecycle-destructive");submit.disabled=true;
   const validate=()=>{if(!saving)submit.disabled=!reason.value.trim()||entry.value.trim()!==operation.toUpperCase();};
   reason.addEventListener("input",validate);entry.addEventListener("input",validate);
   body.insertBefore(reasonLabel,error);body.insertBefore(confirmLabel,error);actions.replaceChildren(cancel(),submit);reason.focus();
  }
  dialog.showModal();continueBtn.focus();
 }
 function lifecycleControls(t,kind,id,state="",allowDelete=true,allowArchive=true){
  if(state==="deleted"){t.append(node("p","Removed from public view. Check Recently deleted for recovery eligibility."));return;}
  if(state==="archived"){add(t,node("p","Archived · hidden from public or active work."),lifecycleButton(kind,id,"restore","Restore this record to management. A Showcase must be approved again before publishing."));return;}
  if(allowArchive)t.append(lifecycleButton(kind,id,"archive","Archive "+id+". The record is retained; its public listing or active workflow will be hidden. Billing is not cancelled by this action."));
  if(allowDelete)t.append(lifecycleButton(kind,id,"delete","Delete "+id+". You can restore it from Recently deleted for seven business days. Permanent NFC addresses and required history remain reserved."));
 }
 function customerNav(key,label){const a=node("a",label,"tap-btn outline");a.href="#"+key;return a;}
 function customerEmpty(s,message,href,label){const e=node("div",null,"customer-empty");e.append(node("p",message));if(href)e.append(link(label,href));s.append(e);}
 function customerProfileName(p){return p.content?.business||p.content?.name||p.slug;}
 function customerTimeline(o){const flow=[["new","Received"],["under_review","In review"],["awaiting_approval","Approval"],["awaiting_payment","Payment"],["paid","Paid"],["in_production","Production"],["ready","Ready"],["completed","Completed"]],i=flow.findIndex(([k])=>k===o.status),t=node("div",null,"customer-timeline");for(const [n,[k,label]] of flow.entries()){const el=node("span",label,n<i?"done":n===i?"current":"");if(n===i)el.setAttribute("aria-current","step");t.append(el);}return t;}
 function customerOrderCard(s,o,approvalOnly=false){
  const t=panel(s),head=node("div",null,"customer-profile-head"),left=node("div");add(left,node("h3","Runi Tap "+(o.tier?o.tier[0].toUpperCase()+o.tier.slice(1):o.kind==="copy"?"additional cards":"order")),chip(o.status),node("p",o.slug||"Physical card order"));add(head,left,node("div",usd(o.amount_cents),"customer-amount"));t.append(head);
  meta(t,[["Quantity",String(o.quantity)+" card(s)"],["Order date",date(o.created_at)],["Reference",o.id]]);
  if(o.destination)t.append(node("p","Permanent destination: "+o.destination));
  t.append(customerTimeline(o));
  if(o.kind==="initial"||o.kind==="redesign"){
   const d=node("details");add(d,node("summary","View front and back design"),proof(o.id,"proof"));d.open=approvalOnly;t.append(d);
  }
  if(o.status==="awaiting_approval"){
   if(approvalOnly){const [l,c]=checkbox("I reviewed both sides, spelling and the permanent destination. I approve this exact design.",false);add(t,l,button("Approve design",()=>{if(!c.checked){status.textContent="Confirm both sides before approval.";return;}return call({action:"approve-proof",slug:o.slug,orderId:o.id,confirmed:true});}));}
   else t.append(customerNav("approvals","Review and approve design"));
  }
  if(o.status==="awaiting_payment"&&!approvalOnly){
   if(state.billingTestEnabled){const initial=o.tier==="connect"&&o.kind==="initial",[l,c]=checkbox("I agree to recurring "+(o.membership_cycle==="annual"?"$95.88/year renewal after the prepaid $79.90 first year.":"$7.99/month membership.")+" Billing begins at activation. Cancel before renewal; we recommend at least 24 hours in advance. Test mode only.",false);if(initial)t.append(l);t.append(button("Test checkout",()=>{if(initial&&!c.checked){status.textContent="Confirm recurring billing terms.";return;}return call({action:"checkout",slug:o.slug,id:o.id,kind:"order",recurringConsent:initial&&c.checked});}));}
   else t.append(node("p","Online payment is not available yet. No payment has been taken here."));
  }
 }
 function renderCustomer(){
  const eligible=p=>["active","canceling"].includes(p.status)&&Date.parse(p.paidUntil)>Date.now();
  const approvals=state.orders.filter(o=>o.status==="awaiting_approval"),open=state.orders.filter(o=>o.status!=="completed"),pending=state.requests.filter(r=>!["completed","declined"].includes(r.status)),active=state.profiles.filter(eligible);
  const s=viewSection("overview","Welcome to My Runi");s.classList.add("customer-welcome");s.append(node("p","Your personalized cards, digital presence and membership, all in one place."),link("Explore Runi Tap","/runi-tap/"));
  const stats=viewSection("overview","At a glance"),g=node("div",null,"portal-grid");stats.append(g);for(const [label,value,view] of [["Orders in progress",open.length,"orders"],["Designs to approve",approvals.length,"approvals"],["Active memberships",active.length,"billing"],["Open requests",pending.length,"support"]]){const t=panel(g);add(t,node("div",String(value),"portal-stat"),node("p",label),customerNav(view,"View details"));}
  const next=viewSection("overview","Your next steps");
  if(approvals.length){const t=panel(next);t.classList.add("customer-action-card");add(t,node("h3","Your design is ready for review"),node("p","Review the engraving and confirm your proof before payment and production."),customerNav("approvals","Review design"));}
  if(state.orders.some(o=>o.status==="awaiting_payment")){const t=panel(next);add(t,node("h3","An order is awaiting payment"),customerNav("orders","View order"));}
  if(!approvals.length&&!state.orders.some(o=>o.status==="awaiting_payment"))next.append(node("p",state.orders.length?"You're all caught up. Track your orders or manage your digital profiles.":"Your first card starts here."),customerNav("orders","My orders"),link("Customize a card","/runi-tap/customize/"));
  for(const [key,n] of [["orders",open.length],["approvals",approvals.length],["profiles",state.profiles.length],["support",pending.length]])$("admin-nav").querySelector('[data-count="'+key+'"]').textContent=n?String(n):"";
  const orders=viewSection("orders","Your orders");if(!state.orders.length)customerEmpty(orders,"No orders are linked to this verified email yet.","/runi-tap/customize/","Start an order");for(const o of state.orders)customerOrderCard(orders,o);
  const appr=viewSection("approvals","Awaiting your approval");if(!approvals.length)customerEmpty(appr,"No designs currently need your approval.");for(const o of approvals)customerOrderCard(appr,o,true);
  const profiles=viewSection("profiles","Your digital cards");if(!state.profiles.length)customerEmpty(profiles,"No Connect profiles are linked to your account.","/runi-tap/customize/?tier=connect","Explore Connect");
  for(const p of state.profiles){const t=panel(profiles),h=node("div",null,"customer-profile-head"),left=node("div");add(left,node("h3",customerProfileName(p)),node("p",p.slug));add(h,left,chip(p.visible?"live":p.status));t.append(h);meta(t,[["Membership",p.cycle||"Not activated"],["Paid through",date(p.paidUntil)],["Included updates",p.remainingUpdates+" / 4"]]);const meter=node("div",null,"customer-meter"),bar=node("span");bar.style.width=Math.max(0,Math.min(100,p.remainingUpdates*25))+"%";meter.append(bar);t.append(meter);
   if(p.content){const d=node("details");d.append(node("summary","Preview profile"));const prev=node("div",null,"customer-readonly");try{prev.innerHTML=renderProfile(projection(p.content),{demo:true,image:p.visible&&p.hasImage?"/tap/"+encodeURIComponent(p.slug)+"/?asset=image":""});}catch{prev.append(node("p","Preview unavailable."));}d.append(prev);t.append(d);}
   const links=node("div",null,"customer-card-links");add(links,p.visible?link("Open my Tap","/tap/"+encodeURIComponent(p.slug)+"/"):null,customerNav("support","Request an update"),customerNav("privacy","Manage Showcase"));t.append(links);
  }
  const copies=viewSection("reorders","Order identical additional cards");copies.append(node("p","$29.99 per identical card for eligible active Connect members. Changes to engraved information require a redesign request."));
  const designs=state.designs.filter(d=>state.profiles.some(p=>p.slug===d.slug&&eligible(p)));if(!designs.length)customerEmpty(copies,"Eligible approved designs will appear here after membership activation.");
  for(const d of designs){const t=panel(copies);add(t,node("h3",d.slug+" · "+(d.description||"Approved design")),proof(d.id,"design"));const [ql,q]=input("Quantity","number","1");q.min="1";q.max="1000";const [cl,c]=checkbox("I reviewed both sides and confirm the original engraved information is still correct.",false);add(t,ql,cl,button("Request identical copies",()=>{if(!c.checked){status.textContent="Confirm the original design first.";return;}return call({action:"reorder",slug:d.slug,designId:d.id,quantity:Number(q.value),confirmed:true});}));}
  const billing=viewSection("billing","Membership & billing");billing.append(node("p",state.billingTestEnabled?"Development test billing is enabled. No live charges are made.":"Secure online billing is not yet enabled."));if(!state.profiles.length)customerEmpty(billing,"No memberships yet.");
  for(const p of state.profiles){const t=panel(billing);add(t,node("h3",customerProfileName(p)),chip(p.status));meta(t,[["Billing cycle",p.cycle||"—"],["Paid through",date(p.paidUntil)],["Renewal",p.cancelAtPeriodEnd?"Cancels at period end":p.status==="pending"?"Starts at activation":"See membership details"]]);if(p.graceUntil)t.append(node("p","Payment grace ends "+date(p.graceUntil)));if(state.billingTestEnabled&&p.status!=="pending")t.append(button("Manage test billing and invoices",()=>call({action:"billing",slug:p.slug})));else t.append(node("p","Payments and invoices will be available when secure billing is enabled."));}
  const privacy=viewSection("privacy","Control public Showcase information");privacy.append(node("p","Your NFC card and public Showcase are separate. Choose only the details you want listed publicly. Your NFC profile is unlisted, not password-protected."));if(!state.profiles.length)customerEmpty(privacy,"No digital profiles yet.");
  for(const p of state.profiles){const t=panel(privacy);add(t,node("h3",customerProfileName(p)),chip(p.showcaseApproved?"approved":p.content?.showcase?.enabled?"awaiting approval":"not listed"));if(["archived","deleted"].includes(p.showcaseLifecycle)){t.append(node("p","This listing has been removed. Contact Runi Designs if you want to discuss a new listing."));continue;}if(!p.content||!eligible(p)){t.append(node("p","Showcase privacy settings are available for active memberships."));continue;}
   const [el,en]=checkbox("Participate in public Showcase",p.content.showcase.enabled);t.append(el);const group=node("div",null,"customer-privacy-fields"),selectedFields=[],selectedLinks=[];
   for(const [k,label] of Object.entries(fields)){if(!p.content[k])continue;const [l,i]=checkbox(label,p.content.showcase.fields.includes(k));selectedFields.push([k,i]);group.append(l);}
   for(const [k,label] of slots){if(!p.content.links[k])continue;const phone=p.content.saveContact!==false&&["call","text"].includes(k),[l,i]=checkbox(phone?"Phone in saved contact":label,p.content.showcase.links.includes(k));if(phone)l.dataset.savedPhone="true";selectedLinks.push([k,i]);group.append(l);}
   const [il,im]=checkbox("Profile image",p.content.showcase.image),[vl,vc]=checkbox("Allow saving public contact information",p.content.showcase.save);vc.disabled=p.content.saveContact===false;function syncPhones(){for(const l of group.querySelectorAll("[data-saved-phone]")){l.hidden=!vc.checked;const i=l.querySelector("input");i.disabled=!vc.checked;if(!vc.checked)i.checked=false;}}vc.addEventListener("change",syncPhones);syncPhones();add(t,group,il,vl,button("Save privacy preferences",()=>call({action:"privacy",slug:p.slug,showcase:{enabled:en.checked,fields:selectedFields.filter(x=>x[1].checked).map(x=>x[0]),links:selectedLinks.filter(x=>x[1].checked).map(x=>x[0]),image:im.checked,save:vc.checked}})),p.showcaseUrl&&p.visible?link("View public listing",p.showcaseUrl):null);
  }
  const support=viewSection("support","How can we help?");support.append(node("p","Request corrections, link changes or a new physical design. Our team reviews your request before making profile changes."));
  if(!state.profiles.length)support.append(link("Contact Runi Designs","/contact/"));
  for(const p of state.profiles){const t=panel(support);t.append(node("h3",customerProfileName(p)));const [kl,k]=select("Request type",eligible(p)?[["update","Profile update"],["redesign","Redesign physical card · $49.99"],["support","General support"]]:[["support","General support"]],eligible(p)?"update":"support"),[dl,details]=input("Tell us what you need","textarea");add(t,node("p",p.remainingUpdates+" of 4 included updates remaining. Additional standard updates are $9.99."),kl,dl,button("Submit request",()=>call({action:"request",slug:p.slug,kind:k.value,details:details.value})));}
  const history=viewSection("support","Request history");if(!state.requests.length)customerEmpty(history,"No requests submitted yet.");for(const r of state.requests){const t=panel(history);add(t,node("h3",r.kind+" · "+r.slug),chip(r.status),node("p",r.details),node("p","Estimated charge: "+usd(r.charge_cents)));if(state.billingTestEnabled&&r.kind==="update"&&r.status==="awaiting_payment_review")t.append(button("Pay $9.99 in test mode",()=>call({action:"checkout",slug:r.slug,id:r.id,kind:"update"})));}
  navigate();
 }
 function render(){
 main.replaceChildren();if(!admin&&workspaceNav){renderCustomer();return;}const pmap=new Map(state.profiles.map(p=>[p.slug,p])),profileItems=[],orderItems=[],requestItems=[],customerItems=[];
 if(admin){const s=viewSection("overview","Business snapshot"),g=node("div",null,"portal-grid");s.append(g);const open=state.orders.filter(o=>!["completed","archived"].includes(o.status)),active=state.profiles.filter(p=>["active","canceling"].includes(p.status)),req=state.requests.filter(r=>!["completed","declined"].includes(r.status)),paid=state.orders.filter(o=>["paid","in_production","ready","completed"].includes(o.status)||o.archivedFrom==="completed");for(const [label,count] of [["Open orders",open.length],["New orders",state.orders.filter(o=>o.status==="new").length],["Active memberships",active.length],["Visible Connect profiles",state.profiles.filter(p=>p.visible).length],["Existing custom cards",(state.legacyProfiles||[]).length],["In grace period",state.profiles.filter(p=>p.status==="grace").length],["Open requests",req.length]]){const t=panel(g);add(t,node("div",String(count),"portal-stat"),node("p",label));}
 const moneyGrid=node("div",null,"portal-grid");s.append(node("h3","Recorded order value"),moneyGrid);for(const [label,value] of [["Open order estimates",open.filter(o=>!paid.includes(o)).reduce((a,o)=>a+(o.amount_cents||0),0)],["Paid-stage order totals",paid.reduce((a,o)=>a+(o.amount_cents||0),0)]]){const t=panel(moneyGrid);add(t,node("div",usd(value),"portal-stat"),node("p",label));}s.append(node("p","Amounts reflect recorded orders, not reconciled revenue or subscription receipts. Lists show up to 250 recent records per category."));
 const recent=viewSection("overview","Recent orders");if(state.orders.length)table(recent,["Order","Status","Estimate","Date"],state.orders.slice(0,6).map(o=>[o.slug||o.tier||"Card order",chip(o.status),usd(o.amount_cents),date(o.created_at)]));else recent.append(node("p","No orders yet."));const quick=node("div",null,"admin-quick");for(const [key,label] of [["orders","View all orders"],["profiles","Manage profiles"],["billing","Review billing"]]){const a=node("a",label);a.href="#"+key;quick.append(a);}recent.append(quick);
 for(const [key,n] of [["orders",open.length],["profiles",state.profiles.length+(state.legacyProfiles||[]).length],["requests",req.length],["trash",(state.trash||[]).filter(x=>x.canRestore).length]])$("admin-nav").querySelector('[data-count="'+key+'"]').textContent=n?String(n):"";
 const customers=viewSection("customers","Customer directory"),map=new Map();for(const p of state.profiles){if(!p.ownerEmail)continue;const c=map.get(p.ownerEmail)||{profiles:[],orders:[]};c.profiles.push(p);map.set(p.ownerEmail,c);}for(const o of state.orders){if(!o.ownerEmail)continue;const c=map.get(o.ownerEmail)||{profiles:[],orders:[]};c.orders.push(o);map.set(o.ownerEmail,c);}if(!map.size)customers.append(node("p","No customers yet."));for(const [email,c] of map){const t=panel(customers);add(t,node("h3",c.profiles[0]?.content?.business||c.profiles[0]?.content?.name||email),node("p",email));meta(t,[["Digital profiles",String(c.profiles.length)],["Orders",String(c.orders.length)],["Order estimates",usd(c.orders.reduce((a,o)=>a+(o.amount_cents||0),0))]]);for(const p of c.profiles)t.append(node("p",p.slug+" · "+p.status));const a=node("a","View customer orders","tap-btn outline");a.href="#orders";a.addEventListener("click",()=>{filterState.orders={search:email,status:""};render();});t.append(a);customerItems.push({el:t,search:[email,...c.profiles.map(p=>p.slug+" "+(p.content?.name||"")+" "+(p.content?.business||""))].join(" "),status:""});}filter(customers,"customers",customerItems);
 const billing=viewSection("billing","Billing overview");billing.append(node("p",state.billingTestEnabled?"Stripe test mode enabled. No live charges.":"Stripe test billing is not enabled."));const bg=node("div",null,"portal-grid");billing.append(bg);for(const [label,value] of [["Awaiting payment",state.orders.filter(o=>o.status==="awaiting_payment").reduce((a,o)=>a+(o.amount_cents||0),0)],["Paid-stage orders",paid.reduce((a,o)=>a+(o.amount_cents||0),0)]]){const t=panel(bg);add(t,node("div",usd(value),"portal-stat"),node("p",label));}billing.append(node("p","Order totals only; actual receipts, refunds and recurring charges are not reconciled here."));const memberships=viewSection("billing","Memberships");if(state.profiles.length)table(memberships,["Profile","Status","Cycle","Paid through"],state.profiles.map(p=>[p.slug,chip(p.status),p.cycle||"—",date(p.paidUntil)]));else memberships.append(node("p","No memberships yet."));}
 if(admin){
 const ls=viewSection("profiles","Existing custom cards");ls.append(node("p","Original NFC addresses and page designs are preserved. These records are separate from paid Connect memberships."));
 for(const p of state.legacyProfiles||[]){const t=panel(ls);add(t,node("h3",p.name),chip(p.type==="legacy"?"existing client · billing not assigned":p.type),node("p",p.tapUrl),link("View Tap page",p.tapUrl),p.showcaseUrl?link("View Showcase page",p.showcaseUrl):null);
 if(p.lifecycle!=="archived")t.append(fullEditor(p,true));lifecycleControls(t,"legacy",p.id,p.lifecycle); }
 const sh=viewSection("showcase","Existing public listings");
 for(const p of state.legacyProfiles||[]){const t=panel(sh);add(t,node("h3",p.profile?.business||p.name),chip(p.lifecycle==="archived"?"profile archived":p.showcaseLifecycle==="archived"?"archived":p.showcaseLifecycle==="deleted"?"deleted":p.approved?"listed":"not listed"),p.showcaseUrl&&p.approved?link("View Showcase",p.showcaseUrl):null,p.lifecycle==="archived"||["archived","deleted"].includes(p.showcaseLifecycle)?null:fullEditor(p,true,true));lifecycleControls(t,"legacy-showcase",p.id,p.showcaseLifecycle); }
 const cs=viewSection("showcase","Connect listings");if(!state.profiles.length)cs.append(node("p","No Connect profiles yet."));
 for(const p of state.profiles){const t=panel(cs),consent=p.content?.showcase?.enabled===true;add(t,node("h3",p.content?.business||p.content?.name||p.slug),chip(!consent?"not opted in":p.showcaseApproved&&p.visible&&p.status!=="expired"?"listed":p.showcaseApproved?"approved · inactive":"awaiting approval"),p.showcaseUrl&&p.visible&&p.status!=="expired"?link("View Showcase",p.showcaseUrl):null,p.lifecycle==="archived"||["archived","deleted"].includes(p.showcaseLifecycle)?null:fullEditor(p,false,true));lifecycleControls(t,"showcase",p.slug,p.showcaseLifecycle); }
 }
 const s=viewSection("profiles",admin?"Connect membership profiles":"Digital profiles");
 if(!state.profiles.length)add(s,node("p","No profiles are linked to this verified account yet."),!admin?link("Start a Connect quote","/runi-tap/customize/?tier=connect"):null);
 for(const p of state.profiles){const t=panel(s);if(admin)profileItems.push({el:t,search:[p.slug,p.ownerEmail,p.content?.business,p.content?.name].join(" "),status:p.status});add(t,node("h3",p.content?.business||p.content?.name||p.slug),admin?chip(p.status):null,node("p",p.slug+" · "+p.status+" · "+(p.visible?"Live":"Inactive")),node("p","Paid through: "+(p.paidUntil||"Not activated")),node("p",p.remainingUpdates+" / 4 included updates remaining"),p.visible?link("View profile","/tap/"+encodeURIComponent(p.slug)+"/"):null);
 if(admin){add(t,node("p","Owner: "+p.ownerEmail));lifecycleControls(t,"profile",p.slug,p.lifecycle);if(p.lifecycle==="archived")continue;const [l,v]=select("Profile visibility",[["auto","Automatic"],["active","Manually active"],["inactive","Manually inactive"]],p.visibilityOverride),[rl,reason]=input("Reason");add(t,l,rl,button("Save visibility",()=>call({action:"visibility",slug:p.slug,value:v.value,reason:reason.value})));
 const [gl,g]=checkbox("Keep profile visible during payment grace",p.graceVisible);add(t,gl,button("Save grace setting",()=>call({action:"grace",slug:p.slug,value:g.checked})));
 t.append(fullEditor(p));
 if(state.billingTestEnabled&&p.status==="pending")t.append(button("Activate test membership",()=>call({action:"activate",slug:p.slug})));
 }else{
 if(p.content){const d=node("details");add(d,node("summary","Showcase privacy settings"));const [el,en]=checkbox("Participate in public Showcase",p.content.showcase.enabled);d.append(el);const selectedFields=[],selectedLinks=[];for(const [k,label] of Object.entries(fields)){if(!p.content[k])continue;const [l,i]=checkbox(label,p.content.showcase.fields.includes(k));selectedFields.push([k,i]);d.append(l);}for(const [k,label] of slots){if(!p.content.links[k])continue;const phone=p.content.saveContact!==false&&["call","text"].includes(k);const [l,i]=checkbox(phone?"Phone number in saved contact":label,p.content.showcase.links.includes(k));if(phone)l.dataset.savedPhone="true";selectedLinks.push([k,i]);d.append(l);}const [il,im]=checkbox("Profile image",p.content.showcase.image),[vl,vc]=checkbox("Save contact (public information only)",p.content.showcase.save);vc.disabled=p.content.saveContact===false;const syncSavedPhones=()=>{for(const l of d.querySelectorAll("[data-saved-phone]")){l.hidden=!vc.checked;const i=l.querySelector("input");i.disabled=!vc.checked;if(!vc.checked)i.checked=false;}};vc.addEventListener("change",syncSavedPhones);syncSavedPhones();add(d,il,vl,button("Save public privacy settings",()=>call({action:"privacy",slug:p.slug,showcase:{enabled:en.checked,fields:selectedFields.filter(x=>x[1].checked).map(x=>x[0]),links:selectedLinks.filter(x=>x[1].checked).map(x=>x[0]),image:im.checked,save:vc.checked}})));t.append(d);}
 const [kl,kind]=select("Request type",[["update","Profile update"],["redesign","Redesign physical card · $49.99"],["support","Support"]],"update"),[dl,details]=input("Request details","textarea");add(t,kl,dl,button("Submit request",()=>call({action:"request",slug:p.slug,kind:kind.value,details:details.value})));
 if(state.billingTestEnabled&&p.status!=="pending")t.append(button("Manage test billing and invoices",()=>call({action:"billing",slug:p.slug})));else add(t,node("p","Membership payments and invoices will be available after secure billing is enabled."));
 }
 }
 if(admin)filter(s,"profiles",profileItems,["pending","active","canceling","grace","expired"].map(x=>[x,x]));
 const orders=viewSection("orders","Orders");
 if(!state.orders.length)orders.append(node("p","No orders yet."));
 for(const o of state.orders){const t=panel(orders);if(admin){const h=node("div",null,"admin-record-heading"),left=node("div");add(left,node("h3",o.slug||"Runi Tap "+(o.tier||o.kind)),chip(o.status),chip(o.tier||o.kind));add(h,left,node("div",usd(o.amount_cents),"admin-order-total"));t.append(h);meta(t,[["Customer",o.ownerEmail||"—"],["Quantity",String(o.quantity)+" card(s)"],["Received",date(o.created_at)],["Reference",o.id]]);orderItems.push({el:t,search:[o.slug,o.tier,o.kind,o.id,o.ownerEmail,o.destination].join(" "),status:o.status});quoteDetails(o.id,t);}else add(t,node("h3",(o.slug||"Card order")+" · "+(o.tier||o.kind)),node("p",o.status+" · "+o.quantity+" card(s) · "+usd(o.amount_cents)),node("small",o.id));if(o.destination)t.append(node("p","Permanent destination: "+o.destination));
 if(o.kind==="initial"||o.kind==="redesign"){const det=node("details");add(det,node("summary","Review original proof"),proof(o.id,"proof"));if(admin)add(det,link("Download original artwork",endpoint+"?action=artwork&id="+encodeURIComponent(o.id)));t.append(det);}
 if(admin){lifecycleControls(t,"order",o.id,o.status==="archived"?"archived":"",o.canDelete,o.canArchive);const transitions={new:["under_review"],under_review:["awaiting_approval"],awaiting_approval:["under_review"],paid:["in_production"],in_production:["ready"],ready:["completed"]};for(const next of transitions[o.status]||[])t.append(button("Move to "+next.replaceAll("_"," "),()=>call({action:"order",slug:o.slug,orderId:o.id,status:next})));}
 else if(o.status==="awaiting_approval"){const [l,c]=checkbox("I reviewed both sides, spelling and permanent destination and approve this exact design.",false);add(t,l,button("Approve proof",()=>{if(!c.checked){status.textContent="Confirm both sides before approval.";return;}return call({action:"approve-proof",slug:o.slug,orderId:o.id,confirmed:true});}));}
 if(!admin&&state.billingTestEnabled&&o.status==="awaiting_payment"){const initial=o.tier==="connect"&&o.kind==="initial";const [l,c]=checkbox("I agree to the recurring "+(o.membership_cycle==="annual"?"$95.88/year renewal after the prepaid $79.90 first year.":"$7.99/month membership.")+" Billing begins at activation. Cancel before renewal; we recommend at least 24 hours in advance. Test mode only.",false);if(initial)t.append(l);t.append(button("Test checkout",()=>{if(initial&&!c.checked){status.textContent="Confirm recurring billing terms.";return;}return call({action:"checkout",slug:o.slug,id:o.id,kind:"order",recurringConsent:initial&&c.checked});}));}
 }
 if(admin)filter(orders,"orders",orderItems,["new","under_review","awaiting_approval","awaiting_payment","paid","in_production","ready","completed","archived"].map(x=>[x,x.replaceAll("_"," ")]));
 if(!admin){const d=section(main,"Order identical additional cards");if(!state.designs.length)d.append(node("p","Approved designs will appear here after proof approval."));for(const design of state.designs){const t=panel(d),p=pmap.get(design.slug);add(t,node("h3",design.slug+" · "+(design.description||"Approved design")),proof(design.id,"design"),node("p","$29.99 each. Engraved information and destination are unchanged. Natural wood and engraving tones may vary."));const [ql,q]=input("Quantity","number","1");q.min="1";q.max="1000";const [cl,c]=checkbox("I reviewed both sides and confirm the original engraved information is still correct.",false);add(t,ql,cl,button("Request identical copies",()=>{if(!c.checked){status.textContent="Confirm the original design first.";return;}return call({action:"reorder",slug:design.slug,designId:design.id,quantity:Number(q.value),confirmed:true});}),node("p","Need different engraved information? Submit a redesigned-card request instead."));}}
 const r=viewSection("requests","Requests");if(!state.requests.length)r.append(node("p","No requests yet."));for(const req of state.requests){const t=panel(r);if(admin)requestItems.push({el:t,search:[req.kind,req.slug,req.details,req.id].join(" "),status:req.status});add(t,node("h3",req.kind+" · "+req.slug),admin?chip(req.status):null,node("p",req.details),node("p",req.status+" · "+usd(req.charge_cents)));if(!admin&&state.billingTestEnabled&&req.kind==="update"&&req.status==="awaiting_payment_review")t.append(button("Pay $9.99 in test mode",()=>call({action:"checkout",slug:req.slug,id:req.id,kind:"update"})));if(admin&&!["completed","declined","awaiting_payment_review"].includes(req.status))for(const next of ["in_progress","completed","declined"])t.append(button(next.replaceAll("_"," "),()=>call({action:"request-status",slug:req.slug,requestId:req.id,status:next})));}
 if(admin){const trash=viewSection("trash","Recently deleted");trash.append(node("p","Recover records until the displayed deadline. Weekends and observed U.S. federal holidays are excluded; deadlines use Eastern Time. Archived records do not expire here."));if(!(state.trash||[]).length)trash.append(node("p","Your recently deleted section is empty."));for(const item of state.trash||[]){const t=panel(trash);add(t,node("h3",({"order":"Order","profile":"Digital profile","showcase":"Showcase","legacy":"Existing digital profile","legacy-showcase":"Existing Showcase"}[item.kind]||item.kind)),node("p",item.label||item.id),node("small",item.id),chip(item.canRestore?"recoverable":"recovery expired"),node("p","Deleted: "+new Date(item.deletedAt).toLocaleString("en-US",{timeZone:"America/New_York",timeZoneName:"short"})),node("p","Restore before: "+new Date(item.restoreUntil).toLocaleString("en-US",{timeZone:"America/New_York",timeZoneName:"short"})),item.canRestore?lifecycleButton(item.kind,item.id,"restore","Restore this record to management. Listings require publication approval again."):node("p","Recovery period ended; scheduled cleanup is pending."));}filter(r,"requests",requestItems,["submitted","in_progress","awaiting_payment_review","completed","declined"].map(x=>[x,x.replaceAll("_"," ")]));const settings=viewSection("settings","Membership settings");add(settings,node("p","3 business days payment grace · 90 calendar days retention · 24-hour cancellation advance notice requested (legal review required)."));for(const [key,label] of [["grace_enabled","Allow payment grace"],["grace_visible","Default profile visibility during grace"],["admin_reminders","Admin reminders"],["customer_reminders","Customer reminders"]]){const [l,c]=checkbox(label,state.settings[key]==="1");const row=node("div",null,"admin-setting");add(row,l,button("Save",()=>call({action:"settings",key,value:c.checked})));settings.append(row);}const n=viewSection("notifications","Notification queue");if(!state.notices.length)n.append(node("p","No scheduled notifications yet."));if(state.notices.length)table(n,["Profile","Type","Due","Status"],state.notices.map(x=>[x.slug,x.kind,date(x.due_at),chip(x.sent_at?"sent":"pending")]));navigate();}
 }
 async function load(message){try{const r=await fetch(endpoint,{cache:"no-store",headers:{"X-Requested-With":"XMLHttpRequest"}});if(r.status===401)throw Error("Session expired or not verified. Reload to sign in.");const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||"Sign-in is unavailable.");state=j;if(workspaceNav)$("admin-account").textContent=j.email;status.textContent=message||(admin?"Secure session · data loaded":"Signed in as "+j.email);render();challenge();}catch(e){main.replaceChildren();if(workspaceNav)$("admin-account").textContent="Access not verified";status.textContent=e.message||"Secure access is unavailable.";if(!admin&&workspaceNav){const s=viewSection("overview","Secure account access");s.append(node("p","My Runi requires a verified customer account. If customer sign-in has not yet been enabled, no account data will be shown."));s.append(link("Return to Runi Tap","/runi-tap/"));navigate();}}}
 load();
}
