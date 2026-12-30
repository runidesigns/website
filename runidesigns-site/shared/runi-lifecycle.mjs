import {businessDayEnd} from "./runi-membership.mjs";
export const key=(kind,id)=>"lifecycle:"+kind+":"+id;
export async function lifecycle(db,kind,id){const r=await db.prepare("SELECT value FROM tap_settings WHERE key=?").bind(key(kind,id)).first();return r?JSON.parse(r.value):null;}
export const blocked=m=>m?.state==="archived"||m?.state==="deleted";
export const orderCanRemove=o=>!!o&&!o.payment_id&&!o.checkout_session_id&&!o.approved_at&&!o.design_id&&["new","under_review","awaiting_approval"].includes(o.status);
export const confirmed=(kind,id,op,b)=>["order","profile","showcase","legacy","legacy-showcase"].includes(kind)&&["archive","delete","restore"].includes(op)&&b.confirmed===true&&b.confirmation===op.toUpperCase()+" "+id;
export function saveLifecycle(db,kind,id,value){return db.prepare("INSERT INTO tap_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(key(kind,id),JSON.stringify(value));}

export async function lifecycleMap(db){return new Map(((await db.prepare("SELECT key,value FROM tap_settings WHERE key LIKE 'lifecycle:%'").all()).results||[]).map(r=>[r.key,JSON.parse(r.value)]));}

export function trashDeadline(time){return businessDayEnd(new Date(time),7).toISOString();}
export function recoverable(mark,now=Date.now()){return mark?.state==="deleted"&&!mark.purging&&Number.isFinite(Date.parse(mark.restoreUntil))&&Date.parse(mark.restoreUntil)>now;}
export function trashMark(previous,time,reason){return {state:"deleted",at:time,reason,restoreUntil:trashDeadline(time),previousState:previous?.state||null};}
