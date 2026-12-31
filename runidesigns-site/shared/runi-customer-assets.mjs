import {cp, mkdir, readFile, writeFile, readdir} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

// Cloudflare Access restricts the rest of the preview host independently.
// Keep all browser resources required to bootstrap My Runi inside its protected path.
export async function scopeCustomerAssets(output){
 const dist=output instanceof URL?fileURLToPath(output):output;
 const page=join(dist,"my-runi"), htmlFile=join(page,"index.html");
 const html=await readFile(htmlFile,"utf8");
 for(const path of ["styles/my-runi.css","styles/runi-profile.css","images/runi-mark.svg","images/runi-wordmark-black.svg"]){
  const target=join(page,path);
  await mkdir(join(target,".."),{recursive:true});
  await cp(join(dist,path),target);
 }
 // Vite's shared module chunks use relative imports. Preserve their directory structure.
 // Include other emitted assets as well so future imports remain resolvable.
 const source=join(dist,"_astro"),target=join(page,"_astro");
 const entries=await readdir(source);
 if(!entries.length)throw Error("My Runi build has no bundled assets");
 await cp(source,target,{recursive:true});
 async function rewriteModules(dir){
  for(const item of await readdir(dir,{withFileTypes:true})){
   const path=join(dir,item.name);
   if(item.isDirectory())await rewriteModules(path);
   else if(/\.(?:m?js|css)$/.test(item.name)){
    const data=await readFile(path,"utf8"),next=data.replace(/(["'(])\/_astro\//g,"$1/my-runi/_astro/");
    if(next!==data)await writeFile(path,next);
   }
  }
 }
 await rewriteModules(target);
 const next=html.replace(/((?:src|href)=["'])\/(?:_astro|styles|images)\//g,m=>m.replace(/\/(?:_astro|styles|images)\//,"/my-runi"+m.match(/\/(?:_astro|styles|images)\//)[0]));
 await writeFile(htmlFile,next);
 if(!next.includes("/my-runi/styles/my-runi.css")||!next.includes("/my-runi/_astro/"))throw Error("My Runi protected asset rewrite did not match the generated page");
}
export default function customerAssets(){
 return {name:"runi-customer-assets",hooks:{"astro:build:done":async ({dir,logger})=>{await scopeCustomerAssets(dir);logger.info("My Runi assets scoped to /my-runi/");}}};
}
