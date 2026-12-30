import {lifecycleMap,saveLifecycle,key} from "./runi-lifecycle.mjs";
import {normalizeProfile} from "./runi-profile.mjs";
const rows=async q=>(await q.all()).results||[];
const raw=p=>({...p,links:Object.fromEntries(Object.entries(p.links||{}).map(([k,v])=>[k,v.value])),customLabel:p.links?.custom?.label});
export async function purgeTrash(env,now=Date.now()){
 if(env.RUNI_TRASH_PURGE_ENABLED!=="1"||!env.RUNI_DB||!env.QUOTE_UPLOADS)return;
 const db=env.RUNI_DB,bucket=env.QUOTE_UPLOADS,marks=await lifecycleMap(db);
 const due=[...marks].filter(([,v])=>v.state==="deleted"&&!v.purged&&Number.isFinite(Date.parse(v.restoreUntil))&&Date.parse(v.restoreUntil)<=now).slice(0,10);
 for(const [marker,old] of due){
  const [,kind,...parts]=marker.split(":"),id=parts.join(":");
  // Claim first; a recovery is never allowed after the deadline, including while cleanup retries.
  const claimed={...old,purging:true};
  const lock=await db.prepare("UPDATE tap_settings SET value=? WHERE key=? AND value=?").bind(JSON.stringify(claimed),marker,JSON.stringify(old)).run();
  if(!lock.meta.changes)continue;
  try{
   if(kind==="order"){
    const o=await db.prepare("SELECT * FROM tap_orders WHERE id=? AND status='deleted'").bind(id).first();
    if(o){
     if(o.payment_id||o.checkout_session_id||o.approved_at||o.design_id||await db.prepare("SELECT id FROM tap_designs WHERE original_order_id=?").bind(id).first())throw Error("Retained order dependency");
     const other=await db.prepare("SELECT id FROM tap_orders WHERE quote_key=? AND id<>? LIMIT 1").bind(o.quote_key,id).first();
     if(!other&&/^quotes\/\d{4}-\d{2}-\d{2}\/[a-f0-9-]{36}\/request\.json$/i.test(o.quote_key)){
      const prefix=o.quote_key.slice(0,-"request.json".length);
      let cursor;
      do{const page=await bucket.list({prefix,cursor,limit:100});for(const obj of page.objects){const k=obj.key;if(k===o.quote_key)continue;if(await db.prepare("SELECT slug FROM tap_profiles WHERE image_key=? LIMIT 1").bind(k).first()||await db.prepare("SELECT id FROM tap_designs WHERE front_key=? OR back_key=? OR artwork_key=? LIMIT 1").bind(k,k,k).first())continue;await bucket.delete(k);}cursor=page.truncated?page.cursor:undefined;}while(cursor);
      await bucket.delete(o.quote_key);
     }
     await db.prepare("DELETE FROM tap_orders WHERE id=? AND status='deleted' AND payment_id IS NULL AND checkout_session_id IS NULL").bind(id).run();
    }
   }else if(kind==="profile"){
    const p=await db.prepare("SELECT * FROM tap_profiles WHERE slug=?").bind(id).first();
    if(p){
     if(p.stripe_subscription_id||["active","canceling","grace"].includes(p.membership_status)||await db.prepare("SELECT id FROM tap_orders WHERE slug=? AND (payment_id IS NOT NULL OR checkout_session_id IS NOT NULL OR status IN ('awaiting_payment','paid','in_production','ready')) LIMIT 1").bind(id).first())throw Error("Retained billing dependency");
     // Scrub digital profile copies while preserving order and engraving history.
     for(const o of await rows(db.prepare("SELECT DISTINCT quote_key FROM tap_orders WHERE slug=?").bind(id))){const f=await bucket.get(o.quote_key);if(f){const rec=await f.json();if(rec.digitalProfile||rec.profileImageKey){delete rec.digitalProfile;delete rec.profileImageKey;await bucket.put(o.quote_key,JSON.stringify(rec),{httpMetadata:{contentType:"application/json; charset=UTF-8"}});}}}
     if(p.image_key&&!await db.prepare("SELECT slug FROM tap_profiles WHERE image_key=? AND slug<>? LIMIT 1").bind(p.image_key,id).first()&&!await db.prepare("SELECT id FROM tap_designs WHERE front_key=? OR back_key=? OR artwork_key=? LIMIT 1").bind(p.image_key,p.image_key,p.image_key).first())await bucket.delete(p.image_key);
     await db.batch([db.prepare("UPDATE tap_profiles SET content_json=NULL,image_key=NULL,visibility_override='inactive',showcase_approved=0,content_deleted_at=?,updated_at=? WHERE slug=?").bind(new Date(now).toISOString(),new Date(now).toISOString(),id),db.prepare("DELETE FROM tap_notice_outbox WHERE slug=? AND sent_at IS NULL").bind(id)]);
    }
   }else if(kind==="showcase"){
    const p=await db.prepare("SELECT content_json FROM tap_profiles WHERE slug=?").bind(id).first();
    if(p?.content_json){const current=JSON.parse(p.content_json),next=normalizeProfile({...raw(current),showcase:{enabled:false}});await db.prepare("UPDATE tap_profiles SET content_json=?,showcase_approved=0 WHERE slug=? AND content_json=?").bind(JSON.stringify(next),id,p.content_json).run();}
   }else if(kind==="legacy"||kind==="legacy-showcase"){
    if(!["founder","mundo"].includes(id))throw Error("Unknown legacy profile");
    const r=await db.prepare("SELECT value FROM tap_settings WHERE key=?").bind("legacy_full_"+id).first();
    if(kind==="legacy"){
     if(r){const p=JSON.parse(r.value);if(p.imageKey?.startsWith("profile-images/admin/"))await bucket.delete(p.imageKey);}
     await db.prepare("DELETE FROM tap_settings WHERE key IN (?,?)").bind("legacy_"+id,"legacy_full_"+id).run();
    }else if(r){const p=JSON.parse(r.value);p.approved=false;p.profile=normalizeProfile({...raw(p.profile),showcase:{enabled:false}});await db.prepare("UPDATE tap_settings SET value=? WHERE key=? AND value=?").bind(JSON.stringify(p),"legacy_full_"+id,r.value).run();}
   }else throw Error("Unknown trash type");
   // Keep only non-content tombstone and timestamps. Required audit history remains separately.
   await saveLifecycle(db,kind,id,{state:"deleted",at:old.at,purged:true,purgedAt:new Date(now).toISOString()}).run();
  }catch(e){console.warn("Runi trash cleanup deferred",kind);/* marker remains hidden and retryable; never log customer details */}
 }
}
