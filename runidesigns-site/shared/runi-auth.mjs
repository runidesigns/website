// Cloudflare Access application JWT validation. Never trust a caller-supplied email.
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const json=s=>JSON.parse(new TextDecoder().decode(decode(s)));
export function reply(data,status=200){return Response.json(data,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});}
export async function identity(request,env,role){
 const issuer=String(env.RUNI_ACCESS_ISSUER||"").replace(/\/$/,""),aud=role==="admin"?env.RUNI_ADMIN_AUD:env.RUNI_CUSTOMER_AUD;
 if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)||!aud)return {error:"Secure sign-in has not been configured.",status:503};
 const token=request.headers.get("Cf-Access-Jwt-Assertion");if(!token||token.length>20000)return {error:"Sign in to continue.",status:401};
 try{
  const [h,p,s,...rest]=token.split(".");if(!h||!p||!s||rest.length)throw Error();
  const header=json(h),claims=json(p),now=Math.floor(Date.now()/1000);
  if(header.alg!=="RS256"||!header.kid||claims.iss!==issuer||!Array.isArray(claims.aud)||!claims.aud.includes(aud)||!Number.isFinite(claims.exp)||claims.exp<=now||claims.nbf&&claims.nbf>now||typeof claims.email!=="string"||!claims.sub)throw Error();
  const keys=await fetch(issuer+"/cdn-cgi/access/certs",{cf:{cacheTtl:300}});if(!keys.ok)throw Error();
  const jwk=(await keys.json()).keys.find(k=>k.kid===header.kid&&k.kty==="RSA");if(!jwk)throw Error();
  const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decode(s),new TextEncoder().encode(h+"."+p)))throw Error();
  const email=claims.email.toLowerCase().trim();
  if(role==="admin"&&!String(env.RUNI_ADMIN_EMAILS||"").toLowerCase().split(",").map(x=>x.trim()).includes(email))return {error:"Access denied.",status:403};
  return {email,subject:claims.sub,role};
 }catch{return {error:"Secure sign-in could not be verified.",status:401};}
}
export function sameOrigin(request){return request.headers.get("origin")===new URL(request.url).origin;}
export async function verifyHuman(request,env,token){
 if(!env.TURNSTILE_SECRET_KEY||typeof token!=="string"||!token)return false;
 const r=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({secret:env.TURNSTILE_SECRET_KEY,response:token,remoteip:request.headers.get("cf-connecting-ip")||undefined,idempotency_key:crypto.randomUUID()})});
 if(!r.ok)return false;const result=await r.json();return result.success===true&&result.action==="portal-request"&&result.hostname===new URL(request.url).hostname;
}
