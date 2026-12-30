export function onRequestGet({request,params}){
 const slug=String(params.slug||"");
 if(slug!=="runi-designs"&&!/^[a-f0-9]{32}$/.test(slug))return new Response("Not found",{status:404,headers:{"cache-control":"no-store"}});
 const url=new URL(request.url);
 url.pathname="/showcase/"+slug+"/";
 return Response.redirect(url.toString(),301);
}
