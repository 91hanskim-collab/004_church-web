import webpush from "npm:web-push@3.6.7";
import {createClient} from "npm:@supabase/supabase-js@2.57.0";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const origin="https://courageous-chaja-4bcd7b.netlify.app";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Content-Type":"application/json"};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
const categories=["notice","bulletin","sermon"];
async function signingKeys(){
  const table=db.from("church_push_keys");
  const {data}=await table.select("keys").eq("id",1).maybeSingle().throwOnError();
  if(data)return data.keys;
  await table.upsert({id:1,keys:webpush.generateVAPIDKeys()},{ignoreDuplicates:true}).throwOnError();
  return (await table.select("keys").eq("id",1).single().throwOnError()).data.keys;
}
Deno.serve(async req=>{
  if(req.method==="OPTIONS")return reply(200,{});
  if(req.method!=="POST")return reply(405,{});
  try{
    const token=req.headers.get("Authorization")?.replace(/^Bearer /i,"");
    if(!token)return reply(401,{});
    const {data:{user}}=await db.auth.getUser(token);
    if(!user)return reply(401,{});
    const {data:member}=await db.from("church_members").select("approved,administrator").eq("id",user.id).single();
    if(!member?.approved)return reply(403,{});
    const body=await req.json();
    const devices=db.from("church_push_devices");
    if(body.action==="key")return reply(200,{key:(await signingKeys()).publicKey});
    if(body.action==="remove"){
      await devices.delete().eq("member",user.id).eq("endpoint",body.endpoint).throwOnError();
      return reply(200,{ok:true});
    }
    if(body.action==="subscribe"){
      const {endpoint,keys}=body.subscription;
      const u=new URL(endpoint);
      if(u.protocol!=="https:"||u.port||u.username||u.password||!(/^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname)))return reply(400,{});
      if(!/^[\w-]{87}$/.test(keys.p256dh)||!/^[\w-]{22}$/.test(keys.auth)||!Array.isArray(body.groups))return reply(400,{});
      await devices.upsert({member:user.id,endpoint,keys:{p256dh:keys.p256dh,auth:keys.auth},groups:categories.filter(x=>body.groups.includes(x))}).throwOnError();
      return reply(200,{ok:true});
    }
    if(body.action!=="send"||!member.administrator)return reply(403,{});
    if(!categories.includes(body.group)||typeof body.title!=="string"||!/^[-\w]{1,64}$/.test(body.id))return reply(400,{});
    const {data:rows}=await devices.select("endpoint,keys,church_members!inner(approved)").eq("church_members.approved",true).contains("groups",[body.group]).throwOnError();
    const vapidDetails={subject:origin,...await signingKeys()};
    const results=await Promise.allSettled(rows.map(async row=>{
      const packet=webpush.generateRequestDetails(row,JSON.stringify({title:body.title.slice(0,100),group:body.group,id:body.id}),{TTL:86400,vapidDetails});
      const r=await fetch(row.endpoint,{method:"POST",headers:packet.headers,body:packet.body,redirect:"error",signal:AbortSignal.timeout(10000)});
      if([404,410].includes(r.status))await devices.delete().eq("endpoint",row.endpoint);
      return r.ok;
    }));
    return reply(200,{sent:results.filter(r=>r.status==="fulfilled"&&r.value).length,total:rows.length});
  }catch{return reply(500,{error:"알림 요청을 처리하지 못했습니다."})}
});
