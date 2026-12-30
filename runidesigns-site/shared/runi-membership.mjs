export function profileVisible(row,now=Date.now()){
 if(!row?.content_json||row.membership_status==="pending"||row.visibility_override==="inactive")return false;
 if(row.visibility_override==="active")return true;
 if(row.membership_status==="grace")return !!row.grace_visible&&Date.parse(row.grace_until)>now;
 if(["active","canceling"].includes(row.membership_status))return Date.parse(row.paid_until)>now;
 return false;
}

export function addMonths(date,months){
 const result=new Date(date),day=result.getUTCDate();result.setUTCDate(1);result.setUTCMonth(result.getUTCMonth()+months);const last=new Date(Date.UTC(result.getUTCFullYear(),result.getUTCMonth()+1,0)).getUTCDate();result.setUTCDate(Math.min(day,last));return result;
}
const etParts=d=>Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).filter(x=>x.type!=="literal").map(x=>[x.type,Number(x.value)]));
const key=d=>d.toISOString().slice(0,10),day=(y,m,d)=>new Date(Date.UTC(y,m-1,d));
function holidays(y){
 const result=new Set(),fixed=(m,d)=>{const x=day(y,m,d);if(x.getUTCDay()===6)x.setUTCDate(x.getUTCDate()-1);if(x.getUTCDay()===0)x.setUTCDate(x.getUTCDate()+1);result.add(key(x));};
 const nth=(m,w,n)=>{const x=day(y,m,1);x.setUTCDate(1+(w-x.getUTCDay()+7)%7+(n-1)*7);result.add(key(x));};
 fixed(1,1);fixed(6,19);fixed(7,4);fixed(11,11);fixed(12,25);nth(1,1,3);nth(2,1,3);nth(9,1,1);nth(10,1,2);nth(11,4,4);
 const may=day(y,5,31);may.setUTCDate(31-(may.getUTCDay()+6)%7);result.add(key(may));return result;
}
export function businessDayEnd(start,days=3){
 const p=etParts(start),d=day(p.year,p.month,p.day);let n=0;
 while(n<days){d.setUTCDate(d.getUTCDate()+1);const y=d.getUTCFullYear(),h=new Set([...holidays(y-1),...holidays(y),...holidays(y+1)]);if(![0,6].includes(d.getUTCDay())&&!h.has(key(d)))n++;}
 d.setUTCDate(d.getUTCDate()+1);
 for(const hour of [4,5]){const x=new Date(d);x.setUTCHours(hour);const local=etParts(x),h=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"2-digit",hourCycle:"h23"}).format(x);if(local.year===d.getUTCFullYear()&&local.month===d.getUTCMonth()+1&&local.day===d.getUTCDate()&&h==="00")return x;}
 return new Date(d.getTime()+5*3600000);
}

export function businessGraceEnd(start){return businessDayEnd(start,3);}
