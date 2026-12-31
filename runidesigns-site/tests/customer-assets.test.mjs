import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {scopeCustomerAssets} from "../shared/runi-customer-assets.mjs";
test("customer asset scope leaves admin and original static assets unchanged",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"runi-assets-"));
 try{
 for(const d of ["my-runi","runi-admin","styles","images","_astro"])await mkdir(join(dir,d));
 const html='<link href="/styles/my-runi.css"><link href="/styles/runi-profile.css"><img src="/images/runi-wordmark-black.svg"><script type="module" src="/_astro/entry.js"></script>';
 for(const p of ["my-runi/index.html","runi-admin/index.html"])await writeFile(join(dir,p),html);
 for(const p of ["styles/my-runi.css","styles/runi-profile.css","images/runi-mark.svg","images/runi-wordmark-black.svg"])await writeFile(join(dir,p),"fixture");
 await writeFile(join(dir,"_astro/entry.js"),'import "./shared.js";const url="/_astro/shared.js";');
 await writeFile(join(dir,"_astro/shared.js"),"export const x=1;");
 await scopeCustomerAssets(dir);
 const next=await readFile(join(dir,"my-runi/index.html"),"utf8");
 for(const p of ["styles/my-runi.css","styles/runi-profile.css","images/runi-wordmark-black.svg","_astro/entry.js"])assert.ok(next.includes("/my-runi/"+p));
 assert.equal(await readFile(join(dir,"runi-admin/index.html"),"utf8"),html);
 assert.match(await readFile(join(dir,"my-runi/_astro/entry.js"),"utf8"),/\/my-runi\/_astro\/shared\.js/);
 assert.equal(await readFile(join(dir,"my-runi/_astro/shared.js"),"utf8"),"export const x=1;");
 assert.match(await readFile(join(dir,"_astro/entry.js"),"utf8"),/url="\/_astro\/shared\.js"/);
 }finally{await rm(dir,{recursive:true,force:true});}
});