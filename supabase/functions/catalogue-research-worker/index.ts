import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { runCatalogueResearch } from "../_shared/catalogue-research.ts";
// @ts-types="../_shared/catalogue-candidate-ranking.d.mts"
import { rankCatalogueCandidates } from "../_shared/catalogue-candidate-ranking.mjs";

const json = (status:number, value:unknown) => Response.json(value,{status});

function candidateFromProduct(x:any) {
  const roles = (x.product_company_roles || []).filter((r:any)=>r.verification_status==="verified");
  const names = (role:string) => roles.filter((r:any)=>r.role===role).map((r:any)=>r.companies?.name).filter(Boolean);
  const primary = (role:string) => {
    const rows=roles.filter((r:any)=>r.role===role);
    const preferred=rows.filter((r:any)=>r.is_primary);
    const unique=[...new Set(names(role))];
    return preferred.length===1 ? preferred[0].companies?.name||null : unique.length===1 ? unique[0] : null;
  };
  return {id:x.id,product_name:x.name,company_name:x.companies?.name||x.subsidiary_companies?.name||"",
    legal_manufacturer:primary("legal_manufacturer"),marketing_authorization_holder:primary("marketing_authorization_holder"),
    marketers:names("marketer"),brand_owners:names("brand_owner"),
    strength_concentration:x.strength_text||[x.strength_value,x.strength_unit].filter(Boolean).join(" "),
    dosage_form:x.dosage_form,release_type:x.release_type,route:x.route,salt_ester:x.salt_ester,
    composition:x.composition,active_ingredients:x.composition,product_variant:x.product_variant};
}

Deno.serve(async (req:Request) => {
  if(req.method!=="POST")return json(405,{error:"Method not allowed"});
  const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!key)return json(500,{error:"Worker configuration unavailable"});
  // Scheduled invocations use the project service identity.
  if(req.headers.get("authorization")!==`Bearer ${key}`)return json(401,{error:"Worker identity required"});
  const db=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:claim,error:claimError}=await db.rpc("claim_catalogue_research_job");
  if(claimError)return json(500,{error:"Could not claim a research job"});
  if(!claim)return json(200,{state:"idle"});
  const job=claim.job;
  const finish=async(state:string,id:string|null,error:string|null)=>{
    const {data,error:failure}=await db.rpc("finish_catalogue_research_job",{
      p_job_id:job.id,p_token:job.lease_token,p_state:state,p_research_id:id,p_error:error
    });
    if(failure||!data)throw new Error("Could not finish the current lease");
  };
  try {
    // Recover a result saved before a previous worker finished its lease.
    const {data:previous,error:previousError}=await db.from("catalogue_ai_research_runs")
      .select("id").eq("research_job_id",job.id).maybeSingle();
    if(previousError)throw new Error("Could not check saved research");
    if(previous){await finish("succeeded",previous.id,null);return json(200,{state:"recovered"});}
    const {data:row,error:rowError}=await db.from("distributor_catalogue_import_rows")
      .select("id,product_name,company_name,strength,dosage_form,release_type,route,salt_ester,composition,pack_size,decision,selected_product_id")
      .eq("id",job.row_id).maybeSingle();
    if(rowError)throw new Error("Could not load the staged row");
    if(!row||row.decision||row.selected_product_id||!row.product_name?.trim()){
      await finish("skipped",null,null);return json(200,{state:"skipped"});
    }
    const {data:prior,error:priorError}=await db.from("catalogue_ai_research_runs")
      .select("id").eq("import_row_id",row.id).limit(1).maybeSingle();
    if(priorError)throw new Error("Could not check row history");
    if(prior){await finish("skipped",null,null);return json(200,{state:"skipped"});}
    const tokens=[...new Set(String(row.product_name).toLowerCase().split(/[^a-z0-9]+/).filter((t:string)=>t.length>0))].slice(0,6);
    const fields="id,name,strength_text,strength_value,strength_unit,dosage_form,release_type,route,salt_ester,composition,product_variant,companies(name,company_type),subsidiary_companies(name),product_company_roles(role,is_primary,verification_status,companies(name))";
    const {data:exact,error:exactError}=await db.rpc("catalogue_exact_name_candidates",{p_name:row.product_name});
    if(exactError)throw new Error("Could not search exact master names");
    const ids=(exact||[]).map((r:any)=>r.id);
    let exactRows:any[]=[];let broadRows:any[]=[];
    if(ids.length){
      const {data,error}=await db.from("products").select(fields).eq("is_published",true).in("id",ids);
      if(error)throw new Error("Could not load exact master candidates");
      exactRows=data||[];
    }
    if(tokens.length){
      const {data,error}=await db.from("products").select(fields)
        .eq("is_published",true).or(tokens.map(t=>`name.ilike.*${t}*`).join(",")).order("name").limit(60);
      if(error)throw new Error("Could not search master products");
      broadRows=data||[];
    }
    const products=[...new Map([...exactRows,...broadRows].map(x=>[x.id,x])).values()].slice(0,60);
    const candidates=rankCatalogueCandidates(products.map(candidateFromProduct),row.product_name,row.company_name||"",12);
    const response=await runCatalogueResearch({import_row_id:row.id,candidate:row,master_candidates:candidates},db,claim.requested_by,job.id);
    const result=await response.json();
    if(!response.ok||!result.research_run_id)throw new Error(result.error||"Research did not save a result");
    await finish("succeeded",result.research_run_id,null);
    return json(200,{state:"succeeded"});
  } catch(error) {
    try {await finish("failed",null,error instanceof Error?error.message:"Research failed");}
    catch {return json(500,{error:"Lease could not be finalized; it will expire for recovery"});}
    return json(200,{state:"retry_or_failed"});
  }
});
