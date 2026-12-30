// Shared pricing and order validation; integer cents, never trust client totals.
export const policy=Object.freeze({blank:3999,direct:4999,connect:5999,copy:2999,redesign:4999,monthly:799,annualFirst:7990,annualRenewal:9588,updates:4,extraUpdate:999,links:12,graceBusinessDays:3,retentionDays:90,cancelNoticeHours:24});
export const money=cents=>"$"+(cents/100).toFixed(2);
export function estimate(tier,quantity,cycle="monthly"){
  if(!["blank","direct","connect"].includes(tier)||!Number.isSafeInteger(quantity)||quantity<1||quantity>100000)throw new Error("Invalid card selection or quantity.");
  if(tier==="connect"&&!["monthly","annual"].includes(cycle))throw new Error("Choose a membership billing cycle.");
  const physical=tier==="connect"?policy.connect+(quantity-1)*policy.copy:policy[tier]*quantity;
  const membership=tier==="connect"?(cycle==="annual"?policy.annualFirst:policy.monthly):0;
  return {physical,membership,total:physical+membership,renewal:tier==="connect"?(cycle==="annual"?policy.annualRenewal:policy.monthly):0};
}
export function directUrl(value){
  if(typeof value!=="string"||value.length>2048||/\s/.test(value))return null;
  try{const u=new URL(value);return ["http:","https:"].includes(u.protocol)&&u.hostname.includes(".")&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
