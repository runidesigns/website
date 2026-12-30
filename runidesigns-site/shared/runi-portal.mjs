import {lifecycle,blocked,orderCanRemove,confirmed,saveLifecycle,lifecycleMap,key as lifeKey,recoverable,trashMark,lifecycleGuard} from "./runi-lifecycle.mjs";
import {prepareAdminProfile,replaceImage,legacyTapChange} from "./runi-admin-profile.mjs";
import {fullLegacyDirectory,fullLegacy,legacyImage,readLegacy,normalizeLegacy,legacyIds} from "./runi-legacy.mjs";
import {checkout,activate,billingPortal,testBillingEnabled} from "./runi-stripe.mjs";
import {identity,reply,sameOrigin,verifyHuman} from "./runi-auth.mjs";
import {policy} from "./runi-tap.mjs";
import {normalizeProfile,projection,fields,slots} from "./runi-profile.mjs";
import {profileVisible} from "./runi-membership.mjs";
const clean=(v,n=2000)=>typeof v==="string"?v.trim().slice(0,n):"";
const now=()=>new Date().toISOString();
const rowList=async(query)=>(await query.all()).results||[];
const selectProfile="SELECT p.*,a.owner_email FROM tap_profiles p JOIN tap_addresses a USING(slug)";
const safeProfile=p=>({slug:p.slug,status:p.membership_status,visible:profileVisible(p),visibilityOverride:p.visibility_override,graceVisible:!!p.grace_visible,paidUntil:p.paid_until,graceUntil:p.grace_until,cycle:p.cycle,showcaseApproved:!!p.showcase_approved,showcaseUrl:p.showcase_approved&&p.showcase_id?"/showcase/"+p.showcase_id+"/":null,content:p.content_json?JSON.parse(p.content_json):null,updatePeriodStart:p.update_period_start,updatePeriodEnd:p.update_period_end,cancelAtPeriodEnd:!!p.cancel_at_period_end});
const isActive=p=>["active","canceling"].includes(p.membership_status)&&Date.parse(p.paid_until)>Date.now();
async function audit(db,slug,actor,action,details){await db.prepare("INSERT INTO tap_audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),slug,actor,action,JSON.stringify(details),now()).run();}
const rawProfile=p=>({...p,links:Object.fromEntries(Object.entries(p.links||{}).map(([k,v])=>[k,v.value])),customLabel:p.links?.custom?.label});
export async function portal(context,role){
 const {request,env}=context,admin=role==="admin",actor=await identity(request,env,role);
 if(actor.error)return reply({ok:false,error:actor.error},actor.status);
 if(!env.RUNI_DB)return reply({ok:false,error:"The portal database has not been configured."},503);
 const db=env.RUNI_DB,url=new URL(request.url),slug=url.searchParams.get("slug"),action=url.searchParams.get("action");
 const profileFor=async s=>admin?db.prepare(selectProfile+" WHERE p.slug=?").bind(s).first():db.prepare(selectProfile+" WHERE p.slug=? AND a.owner_email=?").bind(s,actor.email).first();
 const count=async p=>p.update_period_start&&p.update_period_end?(await db.prepare("SELECT COUNT(*) AS n FROM tap_requests WHERE slug=? AND kind='update' AND status='completed' AND charge_cents=0 AND completed_at>=? AND completed_at<?").bind(p.slug,p.update_period_start,p.update_period_end).first()).n:0;
 try{
 if(request.method==="GET"){
  if(admin&&action==="profile-image"){const id=url.searchParams.get("id"),legacyId=url.searchParams.get("legacy");let key;if(legacyId){if(!legacyIds.includes(legacyId))return reply({ok:false},404);const p=await fullLegacy(db,legacyId);key=p.imageKey;}else{const p=await profileFor(id);key=p?.image_key;}const f=key&&env.QUOTE_UPLOADS&&await env.QUOTE_UPLOADS.get(key);return f?new Response(f.body,{headers:{"content-type":"image/png","cache-control":"no-store","x-content-type-options":"nosniff"}}):reply({ok:false,error:"Image unavailable."},404);}

  if(action==="design"||action==="proof"){
    const id=url.searchParams.get("id"),side=url.searchParams.get("side");if(!["front","back"].includes(side))return reply({ok:false,error:"Invalid side."},400);
    let key;
    if(action==="design"){const d=await db.prepare("SELECT d.*,a.owner_email FROM tap_designs d JOIN tap_addresses a USING(slug) WHERE d.id=?").bind(id).first();if(!d||!admin&&(d.owner_email!==actor.email||blocked(await lifecycle(db,"profile",d.slug))))return reply({ok:false,error:"Not found."},404);key=side==="front"?d.front_key:d.back_key;}
    else{const o=await db.prepare("SELECT * FROM tap_orders WHERE id=?").bind(id).first();if(!o||o.status==="deleted"||!admin&&o.owner_email!==actor.email)return reply({ok:false,error:"Not found."},404);const quote=await env.QUOTE_UPLOADS.get(o.quote_key);const rec=quote?await quote.json():null;key=rec?.previews?.[side]?.key;}
    if(!key)return reply({ok:false,error:"Image unavailable."},404);const f=await env.QUOTE_UPLOADS.get(key);return f?new Response(f.body,{headers:{"content-type":"image/png","cache-control":"no-store","x-content-type-options":"nosniff"}}):reply({ok:false,error:"Image unavailable."},404);
  }
  if(action==="quote"&&admin){const o=await db.prepare("SELECT quote_key FROM tap_orders WHERE id=? AND status<>'deleted'").bind(url.searchParams.get("id")).first();const f=o&&await env.QUOTE_UPLOADS.get(o.quote_key);if(!f)return reply({ok:false,error:"Quote unavailable."},404);const rec=await f.json();return reply({ok:true,quote:{name:rec.name,email:rec.email,phone:rec.phone,deadline:rec.deadline,message:rec.message,artworkName:rec.artwork?.originalName||null}});}
  if(action==="artwork"&&admin){const o=await db.prepare("SELECT * FROM tap_orders WHERE id=?").bind(url.searchParams.get("id")).first();const q=o&&await env.QUOTE_UPLOADS.get(o.quote_key);const rec=q&&await q.json();const key=o?.status==="deleted"?null:rec?.artwork?.key;const f=key&&await env.QUOTE_UPLOADS.get(key);return f?new Response(f.body,{headers:{"content-type":"application/octet-stream","content-disposition":"attachment; filename=\""+(String(rec?.artwork?.originalName||"original-artwork").replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,120)||"original-artwork")+"\"","cache-control":"no-store","x-content-type-options":"nosniff"}}):reply({ok:false,error:"Artwork unavailable."},404);}
  const ps=admin?await rowList(db.prepare(selectProfile+" ORDER BY p.created_at DESC LIMIT 250")):await rowList(db.prepare(selectProfile+" WHERE a.owner_email=? ORDER BY p.created_at DESC").bind(actor.email));
  const orders=admin?await rowList(db.prepare("SELECT * FROM tap_orders ORDER BY created_at DESC LIMIT 250")):await rowList(db.prepare("SELECT * FROM tap_orders WHERE owner_email=? ORDER BY created_at DESC").bind(actor.email));
  const requests=admin?await rowList(db.prepare("SELECT * FROM tap_requests ORDER BY created_at DESC LIMIT 250")):await rowList(db.prepare("SELECT * FROM tap_requests WHERE owner_email=? ORDER BY created_at DESC").bind(actor.email));
  const designs=admin?await rowList(db.prepare("SELECT id,slug,description,approved_at FROM tap_designs ORDER BY approved_at DESC LIMIT 250")):await rowList(db.prepare("SELECT d.id,d.slug,d.description,d.approved_at FROM tap_designs d JOIN tap_addresses a USING(slug) WHERE a.owner_email=? ORDER BY d.approved_at DESC").bind(actor.email));
  const marks=await lifecycleMap(db),rows=ps.map(p=>({p,life:marks.get(lifeKey("profile",p.slug)),show:marks.get(lifeKey("showcase",p.slug))}));
  const profiles=await Promise.all(rows.filter(x=>admin?x.life?.state!=="deleted":!blocked(x.life)).map(async ({p,life,show})=>({...safeProfile(p),remainingUpdates:Math.max(0,policy.updates-await count(p)),showcaseLifecycle:show?.state||"",hasImage:!!p.image_key,...(admin?{ownerEmail:p.owner_email,lifecycle:life?.state||""}:{})})));
  const cleanOrders=orders.filter(o=>o.status!=="deleted"&&(admin||o.status!=="archived")).map(({id,slug,status,kind,amount_cents,quantity,created_at,approved_at,design_id,tier,membership_cycle,destination,owner_email,payment_id,checkout_session_id})=>({id,slug,status,kind,amount_cents,quantity,created_at,approved_at,design_id,tier,membership_cycle,destination,...(admin?{ownerEmail:owner_email,canDelete:orderCanRemove({status,approved_at,design_id,payment_id,checkout_session_id}),canArchive:status==="completed"||orderCanRemove({status,approved_at,design_id,payment_id,checkout_session_id}),archivedFrom:status==="archived"?marks.get(lifeKey("order",id))?.previousStatus:null}:{})}));
  const cleanRequests=requests.filter(r=>admin||!blocked(marks.get(lifeKey("profile",r.slug)))).map(({id,slug,kind,details,status,charge_cents,created_at,updated_at})=>({id,slug,kind,details,status,charge_cents,created_at,updated_at}));
  const trash=admin?[...marks].filter(([,m])=>m.state==="deleted"&&m.restoreUntil&&!m.purged).map(([k,m])=>{const [,kind,...parts]=k.split(":"),id=parts.join(":");const o=orders.find(x=>x.id===id),p=ps.find(x=>x.slug===id);let label=id;if(kind==="order"&&o)label=(o.tier?"Runi Tap "+o.tier:"Card order")+(o.slug?" · "+o.slug:"");else if(p?.content_json){const c=JSON.parse(p.content_json);label=c.business||c.name||id;}else if(kind.startsWith("legacy"))label=id==="founder"?"Runi Designs":"Mundo Latino";return {kind,id,label,deletedAt:m.at,restoreUntil:m.restoreUntil,canRestore:recoverable(m),purging:!!m.purging};}).sort((a,b)=>b.deletedAt.localeCompare(a.deletedAt)):[];
  return reply({ok:true,email:actor.email,billingTestEnabled:testBillingEnabled(env,request),profiles,orders:cleanOrders,requests:cleanRequests,designs:designs.filter(d=>admin||!blocked(marks.get(lifeKey("profile",d.slug)))),...(admin?{trash,legacyProfiles:(await fullLegacyDirectory(db)).filter(p=>p.lifecycle!=="deleted").map(({imageKey,...p})=>({...p,hasImage:!!imageKey,originalImage:p.useOriginalImage?legacyImage(p.id):null})),settings:Object.fromEntries((await rowList(db.prepare("SELECT key,value FROM tap_settings WHERE key IN ('grace_visible','grace_enabled','admin_reminders','customer_reminders')"))).map(x=>[x.key,x.value])),notices:await rowList(db.prepare("SELECT slug,kind,due_at,sent_at FROM tap_notice_outbox ORDER BY due_at DESC LIMIT 60"))}:{})});
 }
 if(request.method!=="POST"||!sameOrigin(request))return reply({ok:false,error:"Request not allowed."},403);
 const max=admin?2200000:100000;if(Number(request.headers.get("content-length")||0)>max)return reply({ok:false,error:"Request too large."},413);
 const raw=await request.text();if(raw.length>max)return reply({ok:false,error:"Request too large."},413);
 const body=JSON.parse(raw),act=body.action;
 if(!admin&&!await verifyHuman(request,env,body.token))return reply({ok:false,error:"Complete human verification."},400);
 if(admin&&act==="lifecycle"){
   const kind=body.kind,target=clean(body.id,100),op=body.operation,reason=clean(body.reason,500);
   if(!target||!reason||!confirmed(kind,target,op,body))return reply({ok:false,error:"Enter a reason and confirm the exact action and record identifier."},400);
   const prev=await lifecycle(db,kind,target),time=now();
   if(op==="restore"&&prev?.state!=="archived"&&!recoverable(prev)||op!=="restore"&&prev?.state==="deleted"||op==="archive"&&prev?.state==="archived")return reply({ok:false,error:"This record cannot be changed."},409);
   let slug=null,statements=[lifecycleGuard(db,kind,target,prev,op)],value=op==="delete"?trashMark(prev,time,reason):{state:op==="restore"?"restored":"archived",at:time,reason};
   if(kind==="order"){
    const o=await db.prepare("SELECT * FROM tap_orders WHERE id=?").bind(target).first();if(!o)return reply({ok:false,error:"Order not found."},404);slug=o.slug;
    if(op==="delete"){
     if(!orderCanRemove(o)||await db.prepare("SELECT id FROM tap_designs WHERE original_order_id=?").bind(target).first())return reply({ok:false,error:"Only unpaid, unapproved orders with no checkout or approved design can be deleted."},409);
     value.previousStatus=o.status;statements.push(db.prepare("INSERT INTO tap_settings(key,value) SELECT '__lifecycle_guard__',NULL WHERE NOT EXISTS(SELECT 1 FROM tap_orders WHERE id=? AND status=? AND payment_id IS NULL AND checkout_session_id IS NULL AND approved_at IS NULL AND design_id IS NULL)").bind(target,o.status));statements.push(db.prepare("UPDATE tap_orders SET status='deleted',updated_at=? WHERE id=? AND status=? AND payment_id IS NULL AND checkout_session_id IS NULL AND approved_at IS NULL AND design_id IS NULL").bind(time,target,o.status));
    }else if(op==="archive"){
     if(o.status!=="completed"&&!orderCanRemove(o))return reply({ok:false,error:"Complete the order or resolve its approval and payment before archiving."},409);
     value.previousStatus=o.status;statements.push(db.prepare("UPDATE tap_orders SET status='archived',updated_at=? WHERE id=? AND status=?").bind(time,target,o.status));
    }else{
     if(!["archived","deleted"].includes(o.status)||!["new","under_review","awaiting_approval","completed"].includes(prev.previousStatus))return reply({ok:false,error:"Order cannot be restored."},409);
     statements.push(db.prepare("UPDATE tap_orders SET status=?,updated_at=? WHERE id=? AND status=?").bind(prev.previousStatus,time,target,o.status));
    }
   }else if(kind==="profile"||kind==="showcase"){
    const p=await profileFor(target);if(!p)return reply({ok:false,error:"Profile not found."},404);slug=p.slug;
    if(kind==="profile"){
     if(op!=="restore"&&(p.stripe_subscription_id||["active","canceling","grace"].includes(p.membership_status)||await db.prepare("SELECT id FROM tap_orders WHERE slug=? AND (payment_id IS NOT NULL OR checkout_session_id IS NOT NULL OR status IN ('awaiting_payment','paid','in_production','ready')) LIMIT 1").bind(target).first()))return reply({ok:false,error:"Resolve membership billing and paid or payable orders before removing this profile."},409);
     if(op==="restore")statements.push(db.prepare("UPDATE tap_profiles SET visibility_override=?,showcase_approved=0,updated_at=? WHERE slug=?").bind(prev.previousVisibility||"auto",time,target));
     else {value.previousVisibility=prev?.previousVisibility||p.visibility_override;statements.push(db.prepare("UPDATE tap_profiles SET visibility_override='inactive',showcase_approved=0,updated_at=? WHERE slug=?").bind(time,target));}
    }else{
     statements.push(db.prepare("UPDATE tap_profiles SET showcase_approved=0,updated_at=? WHERE slug=?").bind(time,target));
    }
   }else{
    if(!legacyIds.includes(target))return reply({ok:false,error:"Existing profile not found."},404);
    // Existing custom pages are disabled by a tombstone; their original source and permanent address are retained.
    if(kind==="legacy"&&op==="restore"){const listing=await lifecycle(db,"legacy-showcase",target);if(!blocked(listing))statements.push(saveLifecycle(db,"legacy-showcase",target,{state:"restored",at:time,reason:"Profile restored; listing requires reapproval."}));}
   }
   try{await db.batch([...statements,saveLifecycle(db,kind,target,value),db.prepare("INSERT INTO tap_audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),slug,actor.email,"admin-"+op,JSON.stringify({kind,target,reason,previous:prev?.state||null}),time)]);}catch{return reply({ok:false,error:"The record changed or recovery expired. Refresh and try again."},409);}
   return reply({ok:true});
 }
 if(admin&&act==="legacy-full"){
   if(!legacyIds.includes(body.id))return reply({ok:false,error:"Unknown existing profile."},400);
   const p=await fullLegacy(db,body.id);if(["archived","deleted"].includes(p.lifecycle))return reply({ok:false,error:"Restore this profile before editing."},409);if(body.approved===true&&["archived","deleted"].includes(p.showcaseLifecycle))return reply({ok:false,error:"Restore or recreate this Showcase listing first."},409);const reason=clean(body.reason,500),internal=p.id==="founder";let next,imageKey;
   try{next=prepareAdminProfile(body.profile,p.profile,body.approved,reason,body.confirmed===true,internal,p.approved,body.image?.mode==="replace");imageKey=await replaceImage(env,p.imageKey,body.image);}catch(e){return reply({ok:false,error:e.message},400);}
   const extras={headline:clean(body.extras?.headline??p.extras.headline,160),translation:clean(body.extras?.translation??p.extras.translation,500),share:typeof body.extras?.share==="boolean"?body.extras.share:p.extras.share};
   const value={profile:next,extras,tapLayout:p.tapLayout,showcaseLayout:p.showcaseLayout,tapPublished:p.tapPublished||legacyTapChange(p.profile,next,body.image)||JSON.stringify(extras)!==JSON.stringify(p.extras),approved:body.approved,showcaseId:p.showcaseId||(p.id==="mundo"?crypto.randomUUID().replace(/-/g,""):null),imageKey,useOriginalImage:(!body.image||body.image.mode==="keep")&&p.useOriginalImage,complimentary:p.id==="mundo"&&body.complimentary===true};
   await db.batch([...(body.approved===true&&p.showcaseLifecycle==="restored"?[saveLifecycle(db,"legacy-showcase",p.id,{state:"published",at:now(),reason})]:[]),db.prepare("INSERT INTO tap_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind("legacy_full_"+p.id,JSON.stringify(value)),db.prepare("INSERT INTO tap_audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),null,actor.email,"legacy-full-edit",JSON.stringify({id:p.id,approved:value.approved,reason,confirmed:body.confirmed===true,imageChanged:body.image?.mode==="replace"}),now())]);return reply({ok:true});
 }
 if(admin&&act==="legacy-profile"){
   if(!legacyIds.includes(body.id))return reply({ok:false,error:"Unknown existing profile."},400);
   let content;try{content=normalizeLegacy(body.id,body.content);}catch(e){return reply({ok:false,error:e.message},400);}
   const previous=await readLegacy(db,body.id);
   await db.batch([db.prepare("INSERT INTO tap_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind("legacy_"+body.id,JSON.stringify(content)),db.prepare("INSERT INTO tap_audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),null,actor.email,"legacy-profile-edit",JSON.stringify({id:body.id,previous:previous.content,next:content}),now())]);return reply({ok:true});
 }
 if(admin&&act==="settings"){
   const allowed=["grace_visible","grace_enabled","admin_reminders","customer_reminders"],key=body.key;
   if(!allowed.includes(key)||typeof body.value!=="boolean")return reply({ok:false,error:"Invalid setting."},400);
   await db.batch([db.prepare("INSERT INTO tap_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(key,body.value?"1":"0"),db.prepare("INSERT INTO tap_audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),null,actor.email,"global-setting",JSON.stringify({key,value:body.value}),now())]);return reply({ok:true});
 }
 const p=body.slug?await profileFor(body.slug):null;
 if(!p&&!(!body.slug&&["checkout","order","approve-proof"].includes(act)))return reply({ok:false,error:"Profile not found."},404);
 const id=crypto.randomUUID(),time=now();
 if(p&&blocked(await lifecycle(db,"profile",p.slug))&&act!=="billing")return reply({ok:false,error:"This profile is archived or deleted."},409);
 if(p&&(body.approved===true||act==="showcase"&&body.value===true)&&blocked(await lifecycle(db,"showcase",p.slug)))return reply({ok:false,error:"Restore the Showcase listing before publishing."},409);
 if(!admin){
  if(act==="checkout")return reply({ok:true,...await checkout(env,request,actor,body,p)});
  if(act==="billing")return reply({ok:true,...await billingPortal(env,request,p)});
  if(act==="privacy"){if(blocked(await lifecycle(db,"showcase",p.slug)))return reply({ok:false,error:"This listing has been removed. Contact Runi Designs for assistance."},409);if(!isActive(p)||!p.content_json)return reply({ok:false,error:"An active membership is required."},409);
   const content=JSON.parse(p.content_json),next=normalizeProfile({...rawProfile(content),showcase:{...body.showcase,palette:content.showcase?.palette}});
   await db.batch([db.prepare("UPDATE tap_profiles SET content_json=?,showcase_approved=CASE WHEN ?=0 THEN 0 ELSE showcase_approved END,updated_at=? WHERE slug=? AND content_json=?").bind(JSON.stringify(next),next.showcase.enabled?1:0,time,p.slug,p.content_json),db.prepare("INSERT INTO tap_audit VALUES(?,?,?,?,?,?)").bind(id,p.slug,actor.email,"showcase-privacy",JSON.stringify(next.showcase),time)]);
   return reply({ok:true});
  }
  if(act==="request"){
   if(!["update","support","redesign"].includes(body.kind)||!clean(body.details))return reply({ok:false,error:"Enter request details."},400);
   if(body.kind!=="support"&&!isActive(p))return reply({ok:false,error:"An active membership is required."},409);
   const recent=await db.prepare("SELECT COUNT(*) AS n FROM tap_requests WHERE owner_email=? AND created_at>?").bind(actor.email,new Date(Date.now()-3600000).toISOString()).first();if(recent.n>=8)return reply({ok:false,error:"Too many requests. Try again later."},429);
   const charge=body.kind==="update"&&await count(p)>=policy.updates?policy.extraUpdate:body.kind==="redesign"?policy.redesign:0;
   await db.prepare("INSERT INTO tap_requests(id,slug,owner_email,kind,details,status,charge_cents,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,p.slug,actor.email,body.kind,clean(body.details),charge?"awaiting_payment_review":"submitted",charge,time,time).run();
   return reply({ok:true,id,chargeCents:charge});
  }
  if(act==="reorder"){const qty=Number(body.quantity),design=await db.prepare("SELECT * FROM tap_designs WHERE id=? AND slug=?").bind(clean(body.designId,100),p.slug).first();
   if(!isActive(p)||!design||body.confirmed!==true||!Number.isSafeInteger(qty)||qty<1||qty>1000)return reply({ok:false,error:"Review the original approved card and confirm a valid quantity."},400);
   const recent=await db.prepare("SELECT COUNT(*) AS n FROM tap_orders WHERE owner_email=? AND created_at>?").bind(actor.email,new Date(Date.now()-3600000).toISOString()).first();if(recent.n>=8)return reply({ok:false,error:"Too many orders. Try again later."},429);
   const original=await db.prepare("SELECT quote_key FROM tap_orders WHERE id=?").bind(design.original_order_id).first();
   await db.batch([db.prepare("INSERT INTO tap_orders(id,slug,owner_email,quote_key,status,created_at,kind,amount_cents,design_id,quantity,approved_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,p.slug,actor.email,original.quote_key,"awaiting_payment",time,"copy",qty*policy.copy,design.id,qty,time,time),db.prepare("INSERT INTO tap_audit VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),p.slug,actor.email,"duplicate-approved",JSON.stringify({orderId:id,designId:design.id,quantity:qty}),time)]);
   return reply({ok:true,id,amountCents:qty*policy.copy});
  }
  if(act==="approve-proof"){
   const o=await db.prepare("SELECT * FROM tap_orders WHERE id=? AND slug IS ? AND owner_email=? AND status='awaiting_approval'").bind(clean(body.orderId,100),p?.slug||null,actor.email).first();
   if(!o||body.confirmed!==true)return reply({ok:false,error:"Review and confirm both sides of the proof."},400);
   const stored=await env.QUOTE_UPLOADS.get(o.quote_key);const rec=stored&&await stored.json();
   if(!rec?.previews?.front?.key||!rec?.previews?.back?.key)return reply({ok:false,error:"Proof files unavailable."},409);
   if(!p){const result=await db.prepare("UPDATE tap_orders SET status='awaiting_payment',approved_at=?,updated_at=? WHERE id=? AND status='awaiting_approval'").bind(time,time,o.id).run();if(!result.meta.changes)return reply({ok:false,error:"Order already updated."},409);await audit(db,null,actor.email,"proof-approved",{orderId:o.id});return reply({ok:true});}
   const result=await db.batch([db.prepare("INSERT INTO tap_designs(id,slug,original_order_id,front_key,back_key,artwork_key,approved_at,destination,description) SELECT ?,slug,id,?,?,?,?,?,? FROM tap_orders WHERE id=? AND status='awaiting_approval'").bind(id,rec.previews.front.key,rec.previews.back.key,rec.artwork?.key||null,time,"https://runidesigns.com/tap/"+p.slug,"Approved original card",o.id),db.prepare("UPDATE tap_orders SET status='awaiting_payment',design_id=?,approved_at=?,updated_at=? WHERE id=? AND status='awaiting_approval'").bind(id,time,time,o.id)]);
   if(!result[1].meta.changes)return reply({ok:false,error:"Order already updated."},409);
   return reply({ok:true});
  }
  return reply({ok:false,error:"Unknown customer action."},400);
 }
 if(act==="activate"){await activate(env,request,p);await audit(db,p.slug,actor.email,"test-activation",{});return reply({ok:true});}
 if(act==="visibility"){if(!["auto","active","inactive"].includes(body.value)||!clean(body.reason,300)||body.value==="active"&&!p.content_json)return reply({ok:false,error:"Choose a visibility setting and enter a reason."},400);
  await db.batch([db.prepare("UPDATE tap_profiles SET visibility_override=?,updated_at=? WHERE slug=?").bind(body.value,time,p.slug),db.prepare("INSERT INTO tap_audit VALUES(?,?,?,?,?,?)").bind(id,p.slug,actor.email,"visibility",JSON.stringify({from:p.visibility_override,to:body.value,reason:clean(body.reason,300)}),time)]);return reply({ok:true});}
 if(act==="grace"){await db.prepare("UPDATE tap_profiles SET grace_visible=?,updated_at=? WHERE slug=?").bind(body.value===true?1:0,time,p.slug).run();await audit(db,p.slug,actor.email,"grace-visibility",{visible:body.value===true});return reply({ok:true});}
 if(act==="showcase"){const permitted=JSON.parse(p.content_json||"null")?.showcase?.enabled===true;if(body.value===true&&!permitted)return reply({ok:false,error:"Customer has not opted in."},409);await db.prepare("UPDATE tap_profiles SET showcase_approved=?,updated_at=? WHERE slug=?").bind(body.value===true?1:0,time,p.slug).run();await audit(db,p.slug,actor.email,"showcase-approval",{approved:body.value===true});return reply({ok:true});}
 if(act==="profile"){if(!p.content_json)return reply({ok:false,error:"No retained content."},409);const previous=JSON.parse(p.content_json),reason=clean(body.reason,500);let next,imageKey;try{next=prepareAdminProfile(body.profile,previous,body.approved,reason,body.confirmed===true,false,!!p.showcase_approved,body.image?.mode==="replace");imageKey=await replaceImage(env,p.image_key,body.image);}catch(e){return reply({ok:false,error:e.message},400);}
 await db.batch([db.prepare("UPDATE tap_profiles SET content_json=?,image_key=?,showcase_approved=?,updated_at=? WHERE slug=?").bind(JSON.stringify(next),imageKey,body.approved?1:0,time,p.slug),db.prepare("INSERT INTO tap_audit VALUES(?,?,?,?,?,?)").bind(id,p.slug,actor.email,"profile-edit",JSON.stringify({approved:body.approved,reason,confirmed:body.confirmed===true,imageChanged:body.image?.mode==="replace"}),time)]);return reply({ok:true});}
 if(act==="order"){const next=body.status,o=await db.prepare("SELECT * FROM tap_orders WHERE id=? AND slug IS ?").bind(clean(body.orderId,100),p?.slug||null).first();const transitions={new:["under_review"],under_review:["awaiting_approval"],awaiting_approval:["under_review"],paid:["in_production"],in_production:["ready"],ready:["completed"]};if(!o||!transitions[o.status]?.includes(next))return reply({ok:false,error:"Invalid order transition. Payment and customer approval cannot be bypassed."},409);await db.prepare("UPDATE tap_orders SET status=?,updated_at=? WHERE id=? AND status=?").bind(next,time,o.id,o.status).run();await audit(db,p?.slug||null,actor.email,"order-status",{id:o.id,to:next});return reply({ok:true});}
 if(act==="request-status"){const r=await db.prepare("SELECT * FROM tap_requests WHERE id=? AND slug=?").bind(clean(body.requestId,100),p.slug).first(),next=body.status;if(!r||!["in_progress","completed","declined"].includes(next)||["completed","declined","awaiting_payment_review"].includes(r.status))return reply({ok:false,error:"Request cannot be changed before required payment."},409);
  if(next==="completed"&&r.kind==="update"&&r.charge_cents===0){
    if(!p.update_period_start||!p.update_period_end)return reply({ok:false,error:"Update allowance is not active."},409);
    const result=await db.prepare("UPDATE tap_requests SET status='completed',completed_at=?,updated_at=? WHERE id=? AND status NOT IN ('completed','declined') AND (SELECT COUNT(*) FROM tap_requests WHERE slug=? AND kind='update' AND charge_cents=0 AND status='completed' AND completed_at>=? AND completed_at<?)<4").bind(time,time,r.id,p.slug,p.update_period_start,p.update_period_end).run();
    if(!result.meta.changes)return reply({ok:false,error:"Included update allowance exhausted. Review the additional update fee."},409);
  }else await db.prepare("UPDATE tap_requests SET status=?,completed_at=?,updated_at=? WHERE id=? AND status NOT IN ('completed','declined')").bind(next,next==="completed"?time:null,time,r.id).run();
  await audit(db,p.slug,actor.email,"request-status",{id:r.id,to:next});return reply({ok:true});
 }
 return reply({ok:false,error:"Unknown administrator action."},400);
 }catch(error){console.error("Runi portal request failed",error?.name);return reply({ok:false,error:typeof error?.message==="string"&&/^(Test billing|Payment is being verified|This item is not eligible|Confirm recurring|Configure the|Verified initial|Profile is not eligible|Subscription activation|Stripe recurring|Order or request not found|Test checkout)/.test(error.message)?error.message:"The request could not be completed. Please review the data or try again."},400);}
}
