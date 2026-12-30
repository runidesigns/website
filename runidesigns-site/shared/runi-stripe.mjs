import {policy} from "./runi-tap.mjs";
import {businessGraceEnd,addMonths} from "./runi-membership.mjs";
const iso=()=>new Date().toISOString();
export function testBillingEnabled(env,request){
 return env.RUNI_STRIPE_TEST_ENABLED==="1"&&/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY||"")&&!!env.STRIPE_WEBHOOK_SECRET&&!!env.RUNI_TEST_ORIGIN&&new URL(request.url).origin===env.RUNI_TEST_ORIGIN;
}
async function stripe(env,path,data,key){
 const response=await fetch("https://api.stripe.com/v1/"+path,{method:data?"POST":"GET",headers:{authorization:"Bearer "+env.STRIPE_SECRET_KEY,"stripe-version":"2024-06-20",...(data?{"content-type":"application/x-www-form-urlencoded"}:{}),...(key?{"idempotency-key":key}:{})},...(data?{body:new URLSearchParams(data)}:{})});
 const r=await response.json();if(!response.ok||r.livemode===true)throw Error("Stripe test operation failed.");return r;
}
const safeUrl=url=>typeof url==="string"&&/^https:\/\/(checkout|billing)\.stripe\.com\//.test(url);
export async function checkout(env,request,actor,body,p){
 if(!testBillingEnabled(env,request))throw Error("Test billing is not configured. No payment has been taken.");
 const db=env.RUNI_DB,kind=body.kind==="update"?"request":"order",table=kind==="request"?"tap_requests":"tap_orders",id=String(body.id||"");
 const row=await db.prepare("SELECT * FROM "+table+" WHERE id=? AND owner_email=?").bind(id,actor.email).first();
 if(!row||(row.slug||null)!==(p?.slug||null))throw Error("Order or request not found.");
 if(kind==="request"&&(row.kind!=="update"||row.status!=="awaiting_payment_review"||row.charge_cents!==policy.extraUpdate)||kind==="order"&&row.status!=="awaiting_payment")throw Error("This item is not eligible for payment.");
 const amount=kind==="order"?row.amount_cents:row.charge_cents;
 if(!Number.isSafeInteger(amount)||amount<=0)throw Error("Invalid payment amount.");
 const initial=kind==="order"&&row.kind==="initial"&&row.tier==="connect";
 if(initial&&body.recurringConsent!==true)throw Error("Confirm recurring billing terms.");
 if(initial&&!row.recurring_consent_at)await db.prepare("UPDATE tap_orders SET recurring_consent_at=? WHERE id=?").bind(iso(),id).run();
 if(row.checkout_session_id){
  const session=await stripe(env,"checkout/sessions/"+encodeURIComponent(row.checkout_session_id));
  if(session.status==="open"&&safeUrl(session.url))return {url:session.url};
  if(session.status==="complete")throw Error("Payment is being verified. Do not pay again.");
  if(session.status!=="expired")throw Error("Payment session is unavailable.");
  await db.prepare("UPDATE "+table+" SET checkout_session_id=NULL,checkout_attempt=checkout_attempt+1 WHERE id=? AND checkout_session_id=?").bind(id,row.checkout_session_id).run();
 }
 const current=await db.prepare("SELECT checkout_attempt FROM "+table+" WHERE id=?").bind(id).first();
 const params={mode:"payment","payment_method_types[0]":"card","line_items[0][price_data][currency]":"usd","line_items[0][price_data][unit_amount]":String(amount),"line_items[0][price_data][product_data][name]":initial?"Runi Tap Connect card and prepaid first membership term":kind==="request"?"Runi Tap additional profile update":"Runi Tap card order","line_items[0][quantity]":"1","metadata[runi_kind]":kind,"metadata[runi_id]":id,"metadata[runi_attempt]":String(current.checkout_attempt),"client_reference_id":id,"invoice_creation[enabled]":"true",success_url:env.RUNI_TEST_ORIGIN+"/my-runi/?payment=processing",cancel_url:env.RUNI_TEST_ORIGIN+"/my-runi/?payment=canceled"};
 if(initial){params.customer_email=actor.email;params.customer_creation="always";params["payment_intent_data[setup_future_usage]"]="off_session";}
 else if(p?.stripe_customer_id)params.customer=p.stripe_customer_id;else params.customer_email=actor.email;
 const session=await stripe(env,"checkout/sessions",params,"runi-checkout-"+kind+"-"+id+"-"+current.checkout_attempt);
 if(!safeUrl(session.url))throw Error("Test checkout is unavailable.");
 await db.prepare("UPDATE "+table+" SET checkout_session_id=? WHERE id=? AND checkout_attempt=?").bind(session.id,id,current.checkout_attempt).run();
 return {url:session.url};
}
export async function activate(env,request,p){
 if(!testBillingEnabled(env,request))throw Error("Test billing is not configured.");
 const db=env.RUNI_DB;
 if(!p.content_json||p.membership_status!=="pending"||p.stripe_subscription_id)throw Error("Profile is not eligible for activation.");
 const o=await db.prepare("SELECT * FROM tap_orders WHERE slug=? AND kind='initial' AND tier='connect' AND status IN ('paid','in_production','ready','completed')").bind(p.slug).first();
 if(!o?.stripe_customer_id||!o?.stripe_payment_method_id||!o.recurring_consent_at)throw Error("Verified initial test payment and consent required.");
 const priceId=p.cycle==="annual"?env.STRIPE_ANNUAL_PRICE_ID:env.STRIPE_MONTHLY_PRICE_ID;
 if(!/^price_/.test(priceId||""))throw Error("Configure the recurring test price first.");
 const price=await stripe(env,"prices/"+encodeURIComponent(priceId));
 if(price.currency!=="usd"||price.unit_amount!==(p.cycle==="annual"?policy.annualRenewal:policy.monthly)||price.recurring?.interval!==(p.cycle==="annual"?"year":"month")||price.recurring?.interval_count!==1)throw Error("Stripe recurring test price does not match approved pricing.");
 await db.prepare("UPDATE tap_profiles SET activation_started_at=COALESCE(activation_started_at,?) WHERE slug=? AND membership_status='pending'").bind(iso(),p.slug).run();
 const fresh=await db.prepare("SELECT activation_started_at FROM tap_profiles WHERE slug=?").bind(p.slug).first(),start=new Date(fresh.activation_started_at),end=addMonths(start,p.cycle==="annual"?12:1);
 if(end.getTime()<=Date.now())throw Error("Activation timestamp needs administrator review.");
 const sub=await stripe(env,"subscriptions",{customer:o.stripe_customer_id,"items[0][price]":priceId,default_payment_method:o.stripe_payment_method_id,trial_end:String(Math.floor(end.getTime()/1000)),"metadata[runi_slug]":p.slug,"trial_settings[end_behavior][missing_payment_method]":"cancel",proration_behavior:"none"},"runi-activate-"+p.slug);
 if(!["trialing","active"].includes(sub.status))throw Error("Subscription activation requires review.");
 await db.prepare("UPDATE tap_profiles SET stripe_subscription_id=?,stripe_customer_id=?,membership_status='active',activated_at=?,paid_until=?,update_period_start=?,update_period_end=?,updated_at=? WHERE slug=? AND membership_status='pending'").bind(sub.id,o.stripe_customer_id,start.toISOString(),end.toISOString(),start.toISOString(),addMonths(start,12).toISOString(),iso(),p.slug).run();
}
export async function billingPortal(env,request,p){
 if(!testBillingEnabled(env,request)||!p?.stripe_customer_id)throw Error("Test billing is unavailable.");
 const cfg=env.STRIPE_PORTAL_CONFIGURATION;if(!/^bpc_/.test(cfg||""))throw Error("Configure the test billing portal first.");
 const session=await stripe(env,"billing_portal/sessions",{customer:p.stripe_customer_id,configuration:cfg,return_url:env.RUNI_TEST_ORIGIN+"/my-runi/"});
 if(!safeUrl(session.url))throw Error("Test billing portal unavailable.");return {url:session.url};
}
async function verifiedEvent(request,env){
 if(!testBillingEnabled(env,request))return null;
 const text=await request.text();if(text.length>2000000)return null;
 const parts=(request.headers.get("stripe-signature")||"").split(","),timestamp=Number(parts.find(x=>x.startsWith("t="))?.slice(2)),sigs=parts.filter(x=>x.startsWith("v1=")).map(x=>x.slice(3));
 if(!Number.isSafeInteger(timestamp)||Math.abs(Date.now()/1000-timestamp)>300||!sigs.length)return null;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const bytes=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(timestamp+"."+text)),expected=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
 const match=sigs.some(s=>{if(s.length!==expected.length)return false;let diff=0;for(let i=0;i<s.length;i++)diff|=s.charCodeAt(i)^expected.charCodeAt(i);return diff===0;});
 if(!match)return null;const event=JSON.parse(text);return event.livemode===false&&event.id&&event.data?.object?event:null;
}
export async function stripeWebhook(request,env){
 if(!env.RUNI_DB)return new Response("Unavailable",{status:503});
 let event;try{event=await verifiedEvent(request,env);}catch{return new Response("Invalid",{status:400});}
 if(!event)return new Response("Invalid signature or test mode disabled",{status:400});
 const db=env.RUNI_DB,o=event.data.object,time=iso();if(await db.prepare("SELECT id FROM tap_stripe_events WHERE id=?").bind(event.id).first())return new Response("OK");
 const statements=[];
 try{
 if(event.type==="checkout.session.completed"&&o.payment_status==="paid"){
  const kind=o.metadata?.runi_kind,id=o.metadata?.runi_id;if(!["order","request"].includes(kind)||!id)return new Response("Ignored");
  const table=kind==="order"?"tap_orders":"tap_requests",row=await db.prepare("SELECT * FROM "+table+" WHERE id=?").bind(id).first();
  if(!row||row.checkout_session_id&&row.checkout_session_id!==o.id||String(row.checkout_attempt)!==o.metadata.runi_attempt||o.currency!=="usd"||o.amount_total!==(kind==="order"?row.amount_cents:row.charge_cents)||!o.payment_intent)throw Error("Checkout does not match order.");
  const payment=await stripe(env,"payment_intents/"+encodeURIComponent(o.payment_intent));
  if(payment.status!=="succeeded"||payment.amount_received!==o.amount_total)throw Error("Payment not confirmed.");
  if(kind==="order")statements.push(db.prepare("UPDATE tap_orders SET status='paid',payment_id=?,stripe_customer_id=?,stripe_payment_method_id=?,checkout_session_id=?,updated_at=? WHERE id=? AND status='awaiting_payment'").bind(payment.id,o.customer||null,payment.payment_method||null,o.id,time,id));
  else statements.push(db.prepare("UPDATE tap_requests SET status='submitted',payment_id=?,checkout_session_id=?,updated_at=? WHERE id=? AND status='awaiting_payment_review'").bind(payment.id,o.id,time,id));
 }else if(["invoice.paid","invoice.payment_failed","customer.subscription.updated","customer.subscription.deleted"].includes(event.type)){
  const subId=event.type.startsWith("invoice.")?o.subscription:o.id;
  if(subId){const p=await db.prepare("SELECT * FROM tap_profiles WHERE stripe_subscription_id=?").bind(subId).first();if(p&&event.created>=p.renewal_event_at){
   const sub=await stripe(env,"subscriptions/"+encodeURIComponent(subId));
   if(event.type==="invoice.paid"&&o.amount_paid>0&&o.billing_reason==="subscription_cycle"){
     const end=Number(sub.current_period_end),amount=p.cycle==="annual"?policy.annualRenewal:policy.monthly;
     if(o.amount_paid!==amount||!Number.isFinite(end))throw Error("Renewal amount or period mismatch.");
     if(end*1000>Date.parse(p.paid_until))statements.push(db.prepare("UPDATE tap_profiles SET membership_status=?,paid_until=?,grace_until=NULL,expired_at=NULL,cancel_at_period_end=?,renewal_event_at=?,updated_at=? WHERE slug=? AND renewal_event_at<=?").bind(sub.cancel_at_period_end?"canceling":"active",new Date(end*1000).toISOString(),sub.cancel_at_period_end?1:0,event.created,time,p.slug,event.created));
   }else if(event.type==="invoice.payment_failed"&&o.billing_reason==="subscription_cycle"&&sub.status==="past_due"&&Date.parse(p.paid_until)<=Date.now()){
     const enabled=(await db.prepare("SELECT value FROM tap_settings WHERE key='grace_enabled'").first())?.value!=="0",end=p.grace_until||businessGraceEnd(new Date(Math.max(Date.parse(p.paid_until),event.created*1000))).toISOString();
     statements.push(db.prepare("UPDATE tap_profiles SET membership_status=?,grace_until=?,expired_at=?,renewal_event_at=?,updated_at=? WHERE slug=? AND renewal_event_at<=?").bind(enabled?"grace":"expired",enabled?end:null,enabled?null:time,event.created,time,p.slug,event.created));
   }else if(event.type==="customer.subscription.deleted"){
     const expired=Date.parse(p.paid_until)<=Date.now()&&(!p.grace_until||Date.parse(p.grace_until)<=Date.now());
     statements.push(db.prepare("UPDATE tap_profiles SET cancel_at_period_end=1,membership_status=?,expired_at=?,renewal_event_at=?,updated_at=? WHERE slug=? AND renewal_event_at<=?").bind(expired?"expired":p.membership_status==="grace"?"grace":"canceling",expired?time:p.expired_at,event.created,time,p.slug,event.created));
   }else if(event.type==="customer.subscription.updated"&&["trialing","active"].includes(sub.status)&&["active","canceling"].includes(p.membership_status)){
     statements.push(db.prepare("UPDATE tap_profiles SET cancel_at_period_end=?,membership_status=?,renewal_event_at=?,updated_at=? WHERE slug=? AND renewal_event_at<=?").bind(sub.cancel_at_period_end?1:0,sub.cancel_at_period_end?"canceling":"active",event.created,time,p.slug,event.created));
   }
  }}
 }
 statements.push(db.prepare("INSERT OR IGNORE INTO tap_stripe_events VALUES(?,?)").bind(event.id,time));await db.batch(statements);return new Response("OK");
 }catch(error){console.error("Stripe test reconciliation failed",event.id,error?.message);return new Response("Retry",{status:503});}
}
