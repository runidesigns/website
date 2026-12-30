export function profileVisible(row,now=Date.now()){
 if(!row?.content_json||row.membership_status==="pending"||row.visibility_override==="inactive")return false;
 if(row.visibility_override==="active")return true;
 if(row.membership_status==="grace")return !!row.grace_visible&&Date.parse(row.grace_until)>now;
 if(["active","canceling"].includes(row.membership_status))return Date.parse(row.paid_until)>now;
 return false;
}
