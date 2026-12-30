import {purgeTrash} from "../shared/runi-trash.mjs";
import {addMonths} from "../shared/runi-membership.mjs";
const DAY=86400000,iso=x=>new Date(x).toISOString();
async function notice(db,row,kind,due,recipients,now){
 if(!Number.isFinite(due)||due>now)return;
 for(const recipient of new Set(recipients)){
  if(!recipient)continue;
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode([row.slug,recipient,kind,iso(due)].join("|")));
  const id=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
  await db.prepare("INSERT OR IGNORE INTO tap_notice_outbox(id,slug,recipient,kind,due_at,created_at) VALUES(?,?,?,?,?,?)").bind(id,row.slug,recipient,kind,iso(due),iso(now)).run();
 }
}
export async function runMaintenance(env,now=Date.now()){
 if(env.RUNI_MAINTENANCE_ENABLED!=="1"||!env.RUNI_DB)return;
 await purgeTrash(env,now);
 const db=env.RUNI_DB,cfg=Object.fromEntries((await db.prepare("SELECT key,value FROM tap_settings").all()).results.map(x=>[x.key,x.value])),admins=String(env.RUNI_ADMIN_EMAILS||"").split(",").map(x=>x.trim()).filter(Boolean);
 const rows=(await db.prepare("SELECT p.*,a.owner_email FROM tap_profiles p JOIN tap_addresses a USING(slug) WHERE p.membership_status<>'pending' ORDER BY p.slug").all()).results;
 for(const row of rows){
  const life=cfg["lifecycle:profile:"+row.slug];if(life&&["archived","deleted"].includes(JSON.parse(life).state))continue;
  const customer=cfg.customer_reminders!=="0"?[row.owner_email]:[],admin=cfg.admin_reminders!=="0"?admins:[],both=[...customer,...admin];
  const end=Date.parse(row.paid_until),grace=Date.parse(row.grace_until),activated=Date.parse(row.activated_at);
  if(["active","canceling"].includes(row.membership_status)){
   if(row.cancel_at_period_end||row.membership_status==="canceling"){
    await notice(db,row,"expiration-7d",Math.max(activated,end-7*DAY),both,now);
    await notice(db,row,"expiration-24h",Math.max(activated,end-DAY),both,now);
    if(end<=now){
     const updated=await db.prepare("UPDATE tap_profiles SET membership_status='expired',expired_at=?,showcase_approved=0,updated_at=? WHERE slug=? AND membership_status IN ('active','canceling') AND cancel_at_period_end=1 AND paid_until=?").bind(iso(end),iso(now),row.slug,row.paid_until).run();
     if(updated.meta.changes)await notice(db,row,"profile-expired",end,both,now);
    }
   }else if(end>now){
    if(row.cycle==="annual")await notice(db,row,"annual-renewal-30d",Math.max(activated,end-30*DAY),customer,now);
    await notice(db,row,"renewal-7d",Math.max(activated,end-7*DAY),customer,now);
    await notice(db,row,"renewal-48h",Math.max(activated,end-2*DAY),customer,now);
   }else await notice(db,row,"renewal-reconciliation-needed",end,admin,now);
  }
  if(row.membership_status==="grace"){
   await notice(db,row,"renewal-payment-failed",end,both,now);
   await notice(db,row,"grace-final-day",grace-DAY,both,now);
   if(grace<=now){const updated=await db.prepare("UPDATE tap_profiles SET membership_status='expired',expired_at=?,showcase_approved=0,updated_at=? WHERE slug=? AND membership_status='grace' AND grace_until=?").bind(iso(grace),iso(now),row.slug,row.grace_until).run();if(updated.meta.changes){await notice(db,row,"profile-expired",grace,both,now);await notice(db,row,"stripe-retry-reconciliation-required",grace,admin,now);}}
  }
  if(row.membership_status==="expired"&&row.expired_at){
   const expires=Date.parse(row.expired_at),purge=expires+90*DAY;
   if(!row.content_deleted_at){
    await notice(db,row,"content-deletion-7d",purge-7*DAY,both,now);
    if(now>=purge&&env.RUNI_RETENTION_ENABLED==="1"&&env.QUOTE_UPLOADS){
     const result=await db.prepare("UPDATE tap_profiles SET content_json=NULL,showcase_approved=0,visibility_override='inactive',content_deleted_at=?,updated_at=? WHERE slug=? AND membership_status='expired' AND expired_at=? AND content_deleted_at IS NULL").bind(iso(now),iso(now),row.slug,row.expired_at).run();
     if(result.meta.changes)await notice(db,row,"content-deleted",purge,both,now);
    }
   }
   const current=await db.prepare("SELECT image_key,content_deleted_at FROM tap_profiles WHERE slug=? AND membership_status='expired'").bind(row.slug).first();
   if(current?.content_deleted_at&&env.RUNI_RETENTION_ENABLED==="1"&&env.QUOTE_UPLOADS){
    if(current.image_key){await env.QUOTE_UPLOADS.delete(current.image_key);await db.prepare("UPDATE tap_profiles SET image_key=NULL WHERE slug=? AND content_deleted_at IS NOT NULL").bind(row.slug).run();}
    const orders=(await db.prepare("SELECT DISTINCT quote_key FROM tap_orders WHERE slug=?").bind(row.slug).all()).results;
    for(const order of orders){const stored=await env.QUOTE_UPLOADS.get(order.quote_key);if(!stored)continue;const record=await stored.json();if(!record.digitalProfile&&!record.profileImageKey)continue;delete record.digitalProfile;delete record.profileImageKey;await env.QUOTE_UPLOADS.put(order.quote_key,JSON.stringify(record),{httpMetadata:{contentType:"application/json; charset=UTF-8"}});}
   }
  }
  if(row.update_period_end&&Date.parse(row.update_period_end)<=now&&["active","canceling"].includes(row.membership_status)&&end>now){
   let start=new Date(row.update_period_start),next=new Date(row.update_period_end);
   while(next.getTime()<=now){start=next;next=addMonths(start,12);}
   await db.prepare("UPDATE tap_profiles SET update_period_start=?,update_period_end=? WHERE slug=? AND update_period_end=?").bind(start.toISOString(),next.toISOString(),row.slug,row.update_period_end).run();
  }
 }
 if(env.RUNI_NOTICE_NOTIFIER){
  const pending=(await db.prepare("SELECT id,slug,recipient,kind,due_at FROM tap_notice_outbox WHERE sent_at IS NULL AND due_at<=? ORDER BY due_at LIMIT 100").bind(iso(now)).all()).results;
  for(const n of pending){try{const r=await env.RUNI_NOTICE_NOTIFIER.fetch("https://runi-notice.internal/send",{method:"POST",headers:{"content-type":"application/json","idempotency-key":n.id},body:JSON.stringify(n)});if(r.ok)await db.prepare("UPDATE tap_notice_outbox SET sent_at=? WHERE id=? AND sent_at IS NULL").bind(iso(now),n.id).run();}catch{}}
 }
}
export default {async scheduled(controller,env){await runMaintenance(env,controller.scheduledTime);}};
