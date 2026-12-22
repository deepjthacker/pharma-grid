import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { runCatalogueResearch } from "../_shared/catalogue-research.ts";

const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return reply(405,{error:"Method not allowed."});
  const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
  if(!token)return reply(401,{error:"Administrator sign-in is required."});
  const url=Deno.env.get("SUPABASE_URL"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!serviceKey)return reply(500,{error:"Research service authentication is not configured."});
  const admin=createClient(url,serviceKey,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:userData,error:userError}=await admin.auth.getUser(token);
  if(userError||!userData.user)return reply(401,{error:"Your session is invalid or expired."});
  const {data:role,error:roleError}=await admin.from("user_roles").select("role").eq("user_id",userData.user.id).eq("role","admin").maybeSingle();
  if(roleError||!role)return reply(403,{error:"Only Pharma Grid administrators can run external catalogue research."});
  let body:any;try{body=await req.json();}catch{return reply(400,{error:"A valid JSON research request is required."});}
  return await runCatalogueResearch(body,admin,userData.user.id);
});
