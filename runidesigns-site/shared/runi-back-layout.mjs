// Logical 480 x 300 engraving canvas. All layouts reserve the bottom brand area.
export const backLayouts=["signature","executive","modern"];
export const backFieldKeys=["name","title","phone","email","website","social","extra"];
const contactKeys=["phone","email","website","social","extra"];
const font=(key,size)=> (key==="name"?"700 ":key==="title"?"600 ":"400 ")+size+"px Arial, sans-serif";
function wrap(measure,text,face,width){
 const lines=[];let line="";
 for(const word of text.split(/\s+/)){
  const candidate=line?line+" "+word:word;
  if(measure(candidate,face)<=width){line=candidate;continue;}
  if(line){lines.push(line);line="";}
  for(const ch of Array.from(word)){if(line&&measure(line+ch,face)>width){lines.push(line);line="";}line+=ch;}
 }
 if(line)lines.push(line);return lines;
}
export function planBack({layout="signature",values={},logo=false,divider=true,icons=false,scale=100},measure){
 if(!backLayouts.includes(layout))layout="signature";
 const identity=["name","title"].filter(k=>String(values[k]||"").trim()),contacts=contactKeys.filter(k=>String(values[k]||"").trim());
 const hasIdentity=identity.length>0,hasContacts=contacts.length>0;
 const hasText=hasIdentity||hasContacts;
 const make=(factor)=>{
  const nameSize=Math.max(15,25*factor),titleSize=Math.max(9,12*factor),contactSize=Math.max(10,14*factor);
  const rows=[],lines=[],rules=[];let image=null,ok=true;
  const group=(keys,area,align,withIcons=false)=>{
   const result=[];for(const key of keys){
    const size=key==="name"?nameSize:key==="title"?titleSize:contactSize;
    const face=font(key,size),text=String(values[key]).trim(),gap=key==="name"?5:key==="title"?4:2;
    const icon=withIcons&&key!=="extra"?key:null;
    const space=icon?22:0;
    const chunks=wrap(measure,text,face,area.w-space);
    for(let i=0;i<chunks.length;i++){
     if(measure(chunks[i],face)>area.w-space+.01)ok=false;
     result.push({key,text:chunks[i],font:face,size,h:size*1.22+(i===chunks.length-1?gap:0),align,x:align==="center"?area.x+area.w/2:area.x+space,icon:i===0?icon:null,iconX:area.x+7});
    }
   }return result;
  };
  const height=a=>a.reduce((n,r)=>n+r.h,0);
  const place=(a,y)=>{for(const r of a){rows.push({...r,y:y+r.size*.61});y+=r.h;}return y;};
  const horizontal=(x,y,w)=>rules.push({x1:x,y1:y,x2:x+w,y2:y});
  const vertical=(x,y,h)=>rules.push({x1:x,y1:y,x2:x,y2:y+h});
  const stack=(area,align,headKeys,bodyKeys,{rule=divider,withIcons=false}={})=>{
   const h=group(headKeys,area,align),c=group(bodyKeys,area,align,withIcons);
   const both=h.length&&c.length;const separation=both?(rule?19:12):0;
   const total=height(h)+height(c)+separation;
   if(total>area.h+.01)ok=false;
   let y=area.y+Math.max(0,(area.h-total)/2);
   y=place(h,y);
   if(both){if(rule)horizontal(align==="center"?area.x+(area.w-48)/2:area.x,y+6,48);y+=separation;}
   place(c,y);
  };
  if(!hasText){if(logo)image={x:130,y:36,w:220,h:190};}
  else if(layout==="signature"){
   let y=24;
   if(logo){image={x:158,y:22,w:164,h:58};y=91;}
   stack({x:38,y,w:404,h:249-y},"center",identity,contacts,{withIcons:false});
  }else if(layout==="executive"){
   const area={x:34,y:24,w:412,h:225};
   if(logo){
    image={x:342,y:23,w:100,h:65};
    const h=group(identity,{x:34,w:294},"left");
    const header=Math.max(65,height(h));
    const c=group(contacts,area,"left",icons);
    const gap=hasContacts?18:0,total=header+gap+height(c);
    if(total>area.h+.01)ok=false;
    const y=area.y+Math.max(0,(area.h-total)/2);
    image.y=y+(header-image.h)/2;
    place(h,y+(header-height(h))/2);
    if(hasContacts&&divider)horizontal(area.x,y+header+6,48);
    place(c,y+header+gap);
   }else stack(area,"left",identity,contacts,{withIcons:icons});
  }else{
   if(logo){
    image={x:29,y:46,w:117,h:180};
    if(divider)vertical(162,29,218);
    stack({x:180,y:23,w:266,h:226},"left",identity,contacts,{withIcons:icons});
   }else if(hasIdentity&&hasContacts){
    const a={x:30,y:24,w:177,h:225},c={x:238,y:24,w:212,h:225};
    if(divider)vertical(222,29,218);
    stack(a,"left",identity,[],{rule:false});
    stack(c,"left",[],contacts,{rule:false,withIcons:icons});
   }else stack({x:34,y:24,w:412,h:225},"left",identity,contacts,{withIcons:icons});
  }
  return {layout,rows,rules,image,ok,contactSize,scale:Math.round(factor*100),icons:icons&&layout!=="signature"};
 };
 const desired=Math.max(.72,Math.min(2,Number(scale)/100||1));
 let result=make(desired);
 for(let factor=desired;!result.ok&&factor>.72;){factor=Math.max(.72,factor-.025);result=make(factor);}
 return result;
}
