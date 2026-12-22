export type AuthUser = { id: string; email?: string };
export type AuthSession = { access_token: string; refresh_token: string; expires_at: number; user: AuthUser };
const SUPABASE_URL = "https://kbpxncgwevpyynyfqaxo.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_1XroH7k81CLV3ysQ-gpYvw_nmUWs3AC";
const SESSION_KEY = "pharma-grid-auth-session";
function saveSession(session: AuthSession | null) { if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session)); else localStorage.removeItem(SESSION_KEY); }
function toSession(data: any): AuthSession | null {
  if (!data?.access_token || !data?.refresh_token || !data?.user?.id) return null;
  return { access_token:data.access_token,refresh_token:data.refresh_token,expires_at:data.expires_at||Math.floor(Date.now()/1000)+(data.expires_in||3600),user:{id:data.user.id,email:data.user.email} };
}
async function authRequest(path:string,body?:unknown,token?:string) {
  const response=await fetch(`${SUPABASE_URL}/auth/v1/${path}`,{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body||{})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.msg||data.message||data.error_description||data.error||"Authentication request failed");
  return data;
}
export async function loadAuthSession():Promise<AuthSession|null>{
  const query=new URLSearchParams(window.location.search);
  const hash=window.location.hash.startsWith("#")?window.location.hash.slice(1):window.location.hash;
  const hashParams=new URLSearchParams(hash);
  const tokenHash=query.get("token_hash");
  const callbackType=query.get("type");
  const callbackError=query.get("error_description")||query.get("error");
  if(callbackError){saveSession(null);throw new Error(decodeURIComponent(callbackError.replace(/\+/g," ")));}
  // Supabase email invitations normally return token_hash + type=invite.
  if(tokenHash&&["invite","signup","recovery","email"].includes(callbackType||"")){
    try{
      const verified=await authRequest("verify",{token_hash:tokenHash,type:callbackType});
      const verifiedSession=toSession(verified);
      if(verifiedSession){
        saveSession(verifiedSession);
        query.delete("token_hash");query.delete("type");query.delete("error");query.delete("error_description");
        const remaining=query.toString();
        window.history.replaceState({},document.title,window.location.pathname+(remaining?"?"+remaining:"")+window.location.hash);
        return verifiedSession;
      }
      throw new Error("Supabase verified the invitation but did not return a login session. Please request a new invitation.");
    }catch(error){saveSession(null);throw new Error(error instanceof Error?error.message:"The invitation link could not be verified. Request a new invitation.");}
  }
  const accessToken=hashParams.get("access_token");
  const refreshToken=hashParams.get("refresh_token");
  if(accessToken&&refreshToken){
    try{
      const response=await fetch(`${SUPABASE_URL}/auth/v1/user`,{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${accessToken}`}});
      const user=await response.json().catch(()=>null);
      if(response.ok&&user?.id){
        const callbackSession:AuthSession={access_token:accessToken,refresh_token:refreshToken,expires_at:Number(hashParams.get("expires_at"))||Math.floor(Date.now()/1000)+Number(hashParams.get("expires_in")||3600),user:{id:user.id,email:user.email}};
        saveSession(callbackSession);
        window.history.replaceState({},document.title,window.location.pathname+window.location.search);
        return callbackSession;
      }
    }catch{}
  }
  const raw=localStorage.getItem(SESSION_KEY);if(!raw)return null;
  try{const stored=JSON.parse(raw) as AuthSession;if(stored.expires_at>Math.floor(Date.now()/1000)+60)return stored;const data=await authRequest("token?grant_type=refresh_token",{refresh_token:stored.refresh_token});const next=toSession(data);saveSession(next);return next;}catch{saveSession(null);return null;}
}
export async function signUpWithEmail(email:string,password:string){
  const data=await authRequest("signup?redirect_to="+encodeURIComponent("https://pharmagrid.online/distributor/"),{email:email.trim().toLowerCase(),password});
  const session=toSession(data.session||data);saveSession(session);return{session,needsEmailConfirmation:!session};
}
export async function sendPasswordRecoveryEmail(email:string,redirectTo="https://pharmagrid.online/admin/"){
  await authRequest("recover?redirect_to="+encodeURIComponent(redirectTo),{email:email.trim().toLowerCase()});
}
export async function signInWithEmail(email:string,password:string){
  const data=await authRequest("token?grant_type=password",{email:email.trim().toLowerCase(),password});
  const session=toSession(data);if(!session)throw new Error("Sign-in returned no session. Confirm your email address and try again.");saveSession(session);return session;
}
export async function updateAccountPassword(session:AuthSession,password:string,currentPassword?:string){
  if(currentPassword!==undefined&&!currentPassword)throw new Error("Enter your current password.");
  if(password.length<8)throw new Error("Use a password with at least 8 characters.");
  let activeSession=session;
  if(session.expires_at<=Math.floor(Date.now()/1000)+60){
    try{
      const refreshed=await authRequest("token?grant_type=refresh_token",{refresh_token:session.refresh_token});
      const next=toSession(refreshed);
      if(!next)throw new Error("Supabase did not return a refreshed login session.");
      activeSession=next;
      saveSession(next);
    }catch(error){
      throw new Error("Your password-reset session has expired. Request a new reset email and open the newest link. "+(error instanceof Error?error.message:""));
    }
  }
  const response=await fetch(`${SUPABASE_URL}/auth/v1/user`,{method:"PUT",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`,"Content-Type":"application/json"},body:JSON.stringify(currentPassword===undefined?{password}:{current_password:currentPassword,password})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
    const detail=data.msg||data.message||data.error_description||data.error||data.error_code||data.code;
    throw new Error(detail?String(detail)+` (HTTP ${response.status})`:`Supabase could not update the password (HTTP ${response.status}). Request a fresh reset email and try the newest link.`);
  }
  return data;
}
export async function inviteAdminDistributor(session:AuthSession,accountId:string){
  const activeSession=session.expires_at<=Math.floor(Date.now()/1000)+60?await loadAuthSession():session;
  if(!activeSession)throw new Error("Your administrator session has expired. Sign in again.");
  const response=await fetch(`${SUPABASE_URL}/functions/v1/invite-distributor`,{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`,"Content-Type":"application/json"},body:JSON.stringify({account_id:accountId})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Could not send the distributor invitation.");
  return data;
}
export async function resendAdminDistributorInvitation(session:AuthSession,accountId:string){
  const activeSession=session.expires_at<=Math.floor(Date.now()/1000)+60?await loadAuthSession():session;
  if(!activeSession)throw new Error("Your administrator session has expired. Sign in again.");
  const response=await fetch(`${SUPABASE_URL}/functions/v1/invite-distributor`,{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`,"Content-Type":"application/json"},body:JSON.stringify({account_id:accountId,action:"resend"})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Could not resend the distributor invitation.");
  return data;
}
export async function acceptDistributorInvitation(session:AuthSession){
  const response=await fetch(`${SUPABASE_URL}/functions/v1/invite-distributor`,{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${session.access_token}`,"Content-Type":"application/json"},body:JSON.stringify({action:"accept"})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Could not activate distributor access.");
  return data;
}

export async function signOut(session:AuthSession|null){
  try{if(session)await fetch(`${SUPABASE_URL}/auth/v1/logout`,{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${session.access_token}`}});}finally{saveSession(null);}
}
async function apiRequest(path:string,session:AuthSession,method="GET",body?:unknown,prefer?:string){
  let activeSession=session;
  if(session.expires_at<=Math.floor(Date.now()/1000)+60){
    const refreshed=await loadAuthSession();
    if(!refreshed)throw new Error("Your session has expired. Please sign in again.");
    activeSession=refreshed;
  }
  const response=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{method,headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`,"Content-Type":"application/json",...((method==="POST"||method==="PATCH"||method==="DELETE")?{Prefer:prefer||"return=representation"}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(data?.message||data?.hint||data?.details||"Database request failed");return data;
}
export async function getAdminRole(session:AuthSession):Promise<boolean>{
  const rows=await apiRequest(`user_roles?select=role&user_id=eq.${encodeURIComponent(session.user.id)}`,session);
  return Array.isArray(rows)&&rows.some((row:any)=>["admin","review_manager","data_manager","distributor_manager","analytics_viewer"].includes(row.role));
}
export async function getMyAdminRole(session:AuthSession):Promise<string|null>{
  const rows=await apiRequest(`user_roles?select=role&user_id=eq.${encodeURIComponent(session.user.id)}`,session);
  return Array.isArray(rows)?(rows.find((row:any)=>["admin","review_manager","data_manager","distributor_manager","analytics_viewer"].includes(row.role))?.role||null):null;
}
export async function fetchAdminRoles(session:AuthSession){
  return apiRequest("rpc/admin_list_user_roles",session,"POST",{});
}
export async function assignAdminRole(session:AuthSession,email:string,role:string){
  return apiRequest("rpc/admin_assign_user_role",session,"POST",{p_email:email,p_role:role});
}
export async function removeAdminRole(session:AuthSession,userId:string){
  return apiRequest("rpc/admin_remove_user_role",session,"POST",{p_user_id:userId});
}
export async function submitDirectoryDispute(session:AuthSession|null,payload:{entity_type:string;reason:string;explanation?:string;product_id?:string;account_id?:string;company_id?:string;brand_id?:string}){
  if(!session)throw new Error("Sign in to submit a directory report.");
  return apiRequest("rpc/submit_directory_dispute",session,"POST",{p_entity_type:payload.entity_type,p_reason:payload.reason,p_explanation:payload.explanation||null,p_product_id:payload.product_id||null,p_account_id:payload.account_id||null,p_company_id:payload.company_id||null,p_brand_id:payload.brand_id||null});
}
export async function fetchDirectoryDisputes(session:AuthSession,status:string|null="pending"){
  return apiRequest("rpc/admin_list_directory_disputes",session,"POST",{p_status:status});
}
export async function fetchAdminDashboardSummary(session:AuthSession){
  const since=encodeURIComponent(new Date(Date.now()-30*24*60*60*1000).toISOString());
  const [approvedAccounts,publicListings,pendingProposals,pendingDisputes,sourceDuplicates,activity,recentActions]=await Promise.all([
    apiRequest("distributor_accounts?select=id&account_status=eq.approved&limit=10000",session),
    apiRequest("distributor_public_profiles?select=account_id&public_listing_enabled=eq.true&limit=10000",session),
    apiRequest("directory_entry_proposals?select=id&status=eq.pending&limit=10000",session),
    fetchDirectoryDisputes(session,"pending"),
    apiRequest("admin_catalogue_import_rows?select=id&row_status=eq.duplicate_source&limit=10000",session),
    apiRequest("distributor_analytics_events?select=id&created_at=gte."+since+"&limit=10000",session),
    apiRequest("audit_events?select=id,entity_type,action,created_at,details&order=created_at.desc&limit=5",session)
  ]);
  return {
    approvedAccounts:Array.isArray(approvedAccounts)?approvedAccounts.length:0,
    publicListings:Array.isArray(publicListings)?publicListings.length:0,
    pendingProposals:Array.isArray(pendingProposals)?pendingProposals.length:0,
    pendingDisputes:Array.isArray(pendingDisputes)?pendingDisputes.length:0,
    sourceDuplicates:Array.isArray(sourceDuplicates)?sourceDuplicates.length:0,
    activity30d:Array.isArray(activity)?activity.length:0,
    recentActions:Array.isArray(recentActions)?recentActions:[]
  };
}
export async function reviewDirectoryDispute(session:AuthSession,id:string,decision:string,note:string){
  return apiRequest("rpc/admin_review_directory_dispute",session,"POST",{p_dispute_id:id,p_decision:decision,p_note:note});
}
export async function recordSearchDemand(searchType:string,term:string,resultCount:number,distributorCount:number){
  return apiRequest("rpc/record_search_demand",publicReadSession,"POST",{p_search_type:searchType,p_search_term:term,p_result_count:resultCount,p_distributor_count:distributorCount});
}
export async function fetchSearchDemandSummary(session:AuthSession){
  return apiRequest("rpc/admin_search_demand_summary",session,"POST",{});
}
export async function setDistributorSponsorship(session:AuthSession,accountId:string,active:boolean,placement="directory",endsAt:string|null=null){
  return apiRequest("rpc/admin_set_distributor_sponsorship",session,"POST",{p_account_id:accountId,p_active:active,p_placement:placement,p_ends_at:endsAt});
}
export async function fetchAdminSponsorships(session:AuthSession){
  return apiRequest("rpc/admin_list_distributor_sponsorships",session,"POST",{});
}
export async function submitDistributorRegistration(session:AuthSession,account:Record<string,unknown>,publicProfile:Record<string,unknown>,claims:Array<Record<string,unknown>>){
  return apiRequest("rpc/submit_distributor_registration",session,"POST",{p_account:account,p_public_profile:publicProfile,p_claims:claims});
}

export async function fetchMyDistributorWorkspace(session:AuthSession){
  // Read both membership ownership and direct creator ownership. The latter is
  // an RLS-authorised fallback for the account owner if membership visibility
  // is delayed or a membership row is not returned by the REST policy.
  const [memberships,ownedAccounts]=await Promise.all([
    apiRequest("distributor_memberships?select=account_id,member_role,membership_status&user_id=eq."+encodeURIComponent(session.user.id)+"&order=created_at.asc",session),
    apiRequest("distributor_accounts?select=id&created_by=eq."+encodeURIComponent(session.user.id)+"&order=created_at.desc",session)
  ]);
  const membershipIds=(memberships||[]).filter((m:any)=>m.membership_status==="active").map((m:any)=>String(m.account_id||""));
  const ownedIds=(ownedAccounts||[]).map((a:any)=>String(a.id||""));
  const accountIds=[...new Set<string>([...membershipIds,...ownedIds].filter((id:string)=>Boolean(id)))];
  if(!accountIds.length)return {memberships:memberships||[],account:null,application:null,claims:[],profile:null};
  const inFilter="("+accountIds.map((id:string)=>encodeURIComponent(id)).join(",")+")";
  const [accounts,applications,claims,profiles,serviceAreas,analyticsEvents]=await Promise.all([
    apiRequest("distributor_accounts?select=id,legal_business_name,gstin,drug_license_number,contact_person,login_email,contact_mobile,business_address,business_pincode,business_city_name,business_district_name,business_state_name,account_status,review_note,documents_pending,documents_due_at,approval_basis,submitted_at,reviewed_at&id=in."+inFilter+"&order=created_at.desc",session),
    apiRequest("distributor_applications?select=id,account_id,status,review_note,submitted_at,reviewed_at&account_id=in."+inFilter+"&order=submitted_at.desc",session),
    apiRequest("distributorship_claims?select=id,account_id,scope,company_id,division_id,brand_id,product_id,requested_name,requested_parent_name,status,review_note,submitted_at,reviewed_at&account_id=in."+inFilter+"&order=submitted_at.desc",session),
    apiRequest("distributor_public_profiles?select=account_id,display_name,public_phone,public_whatsapp,public_email,public_address,city_name,district_name,state_name,website_url,logo_url,business_description,public_listing_enabled&account_id=in."+inFilter,session),
    apiRequest("distributor_service_areas?select=id,pincode,district_id,state_id,district_name,state_name,coverage_scope,verification_status,created_at&account_id=in."+inFilter+"&order=pincode.asc",session),
    apiRequest("distributor_analytics_events?select=event_type,created_at,product_id&account_id=in."+inFilter+"&created_at=gte."+encodeURIComponent(new Date(Date.now()-30*86400000).toISOString())+"&order=created_at.desc&limit=2000",session)
  ]);
  const account=(accounts||[])[0]||null;
  const accountId=account?.id;
  const accountClaims=(claims||[]).filter((x:any)=>x.account_id===accountId);
  // Expand approved company/division/brand authorisations into their current
  // product catalogue. Product-level claims remain one-product exceptions.
  const approvedScopes=accountClaims.filter((claim:any)=>claim.status==="approved");
  const productRequests=approvedScopes.flatMap((claim:any)=>{
    if(claim.scope==="product"&&claim.product_id)return [{claimId:claim.id,filter:"id=eq."+encodeURIComponent(claim.product_id)}];
    if(claim.scope==="company"&&claim.company_id)return [{claimId:claim.id,filter:"company_id=eq."+encodeURIComponent(claim.company_id)}];
    if(claim.scope==="division"&&claim.division_id)return [{claimId:claim.id,filter:"division_id=eq."+encodeURIComponent(claim.division_id)}];
    if(claim.scope==="brand"&&claim.brand_id)return [{claimId:claim.id,filter:"brand_id=eq."+encodeURIComponent(claim.brand_id)}];
    return [];
  });
  const productResults=await Promise.all(productRequests.map(async (request:{claimId:string;filter:string})=>{
    const rows=await apiRequest("products?select=id,name,company_id,division_id,brand_id&"+request.filter+"&order=name.asc",session);
    return {claimId:request.claimId,products:Array.isArray(rows)?rows:[]};
  }));
  const coveredProductsByClaim:Record<string,any[]>={};
  for(const result of productResults)coveredProductsByClaim[result.claimId]=result.products;
  const enrichedClaims=accountClaims.map((claim:any)=>({...claim,covered_products:coveredProductsByClaim[claim.id]||[]}));
  const excludedProductIds=await apiRequest("rpc/get_my_distributor_product_exclusions",session,"POST",{p_account_id:accountId}).catch(()=>[]);
  // Fetch service areas against the selected account directly. The broader IN
  // query can be affected by membership/ownership visibility during account
  // onboarding; this exact-account read keeps already-created districts visible.
  const exactServiceAreas=await apiRequest("distributor_service_areas?select=id,account_id,pincode,district_id,state_id,district_name,state_name,coverage_scope,verification_status,review_note,reviewed_at,created_at&account_id=eq."+encodeURIComponent(accountId)+"&order=created_at.desc",session);
  return {memberships:memberships||[],account,application:(applications||[]).find((x:any)=>x.account_id===accountId)||null,claims:enrichedClaims,excludedProductIds:Array.isArray(excludedProductIds)?excludedProductIds:[],profile:(profiles||[]).find((x:any)=>x.account_id===accountId)||null,serviceAreas:Array.isArray(exactServiceAreas)?exactServiceAreas:((serviceAreas||[]).filter((x:any)=>x.account_id===accountId)),analyticsEvents:analyticsEvents||[]};
}


export async function setMyDistributorProductAvailability(session:AuthSession,accountId:string,productIds:string[],isAvailable:boolean){
  if(!productIds.length)return 0;
  return apiRequest("rpc/set_distributor_product_availability",session,"POST",{p_account_id:accountId,p_product_ids:productIds,p_is_available:isAvailable});
}

export async function fetchMyDistributorDocuments(session:AuthSession,accountId:string){if(!accountId)return [];return apiRequest("distributor_documents?select=id,account_id,document_type,document_label,document_number,original_filename,file_size,expires_on,verification_status,uploaded_at,uploaded_by,review_note&account_id=eq."+encodeURIComponent(accountId)+"&order=uploaded_at.desc",session);}
export async function uploadMyDistributorDocument(session:AuthSession,accountId:string,file:File,metadata:{documentType:"gst_certificate"|"drug_licence"|"other";documentLabel:string;documentNumber:string;expiresOn:string}){
 if(!["application/pdf","image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("Upload a PDF, JPG, PNG or WebP document.");
 if(file.size<=0||file.size>10*1024*1024)throw new Error("Document must be between 1 byte and 10 MB.");
 const active=session.expires_at<=Math.floor(Date.now()/1000)+60?await loadAuthSession():session;if(!active)throw new Error("Session expired. Sign in again.");
 const path=accountId+"/"+Date.now()+"-"+(file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"document");
 const up=await fetch(SUPABASE_URL+"/storage/v1/object/distributor-documents/"+path,{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+active.access_token,"Content-Type":file.type},body:file});
 const ud=await up.json().catch(()=>({}));if(!up.ok)throw new Error(ud.message||ud.error||"Private document upload failed.");
 try{return await apiRequest("distributor_documents",active,"POST",{account_id:accountId,document_type:metadata.documentType,document_label:metadata.documentLabel.trim()||null,document_number:metadata.documentNumber.trim()||null,original_filename:file.name,object_path:path,mime_type:file.type,file_size:file.size,expires_on:metadata.expiresOn||null,uploaded_by:active.user.id,verification_status:"pending"},"return=representation");}
 catch(err){await fetch(SUPABASE_URL+"/storage/v1/object/distributor-documents/"+path,{method:"DELETE",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+active.access_token}}).catch(()=>undefined);throw err;}
}
export async function deleteMyPendingDistributorDocument(session:AuthSession,documentId:string){
 const rows=await apiRequest("distributor_documents?select=id,account_id,object_path,uploaded_by,verification_status&id=eq."+encodeURIComponent(documentId),session);
 const doc=Array.isArray(rows)?rows[0]:null;
 if(!doc)throw new Error("Document not found or access unavailable.");
 if(doc.verification_status!=="pending"||doc.uploaded_by!==session.user.id)throw new Error("Only your own documents that are still pending review can be deleted.");
 const deleted=await apiRequest("distributor_documents?id=eq."+encodeURIComponent(documentId)+"&verification_status=eq.pending&uploaded_by=eq."+encodeURIComponent(session.user.id),session,"DELETE",undefined,"return=representation");
 if(!Array.isArray(deleted)||!deleted.length)throw new Error("The document could not be deleted. It may already have been reviewed.");
 const active=session.expires_at<=Math.floor(Date.now()/1000)+60?await loadAuthSession():session;
 if(!active)throw new Error("Document record deleted, but your session expired before the stored file could be removed. Contact the administrator.");
 const response=await fetch(SUPABASE_URL+"/storage/v1/object/distributor-documents/"+doc.object_path,{method:"DELETE",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+active.access_token}});
 if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error("Document record deleted, but stored file cleanup failed: "+(data.message||data.error||"please contact the administrator."));}
 return true;
}

export async function createMyDistributorDocumentUrl(session:AuthSession,id:string){const rows=await apiRequest("distributor_documents?select=object_path&id=eq."+encodeURIComponent(id),session);const path=rows?.[0]?.object_path;if(!path)throw new Error("Document not found or access unavailable.");const active=session.expires_at<=Math.floor(Date.now()/1000)+60?await loadAuthSession():session;if(!active)throw new Error("Session expired. Sign in again.");const res=await fetch(SUPABASE_URL+"/storage/v1/object/sign/distributor-documents/"+path,{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+active.access_token,"Content-Type":"application/json"},body:JSON.stringify({expiresIn:300})});const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.message||data.error||"Could not open document.");const signed=data.signedURL||data.signedUrl;if(!signed)throw new Error("No secure document link returned.");return signed.startsWith("http")?signed:SUPABASE_URL+"/storage/v1"+(signed.startsWith("/")?signed:"/"+signed);}

export async function saveMyDistributorProfile(session:AuthSession,accountId:string,accountPatch:Record<string,unknown>,profilePatch:Record<string,unknown>){
  if(Object.keys(accountPatch).length)await apiRequest("distributor_accounts?id=eq."+encodeURIComponent(accountId),session,"PATCH",{...accountPatch,updated_at:new Date().toISOString()});
  if(Object.keys(profilePatch).length)await apiRequest("distributor_public_profiles?account_id=eq."+encodeURIComponent(accountId),session,"PATCH",{...profilePatch,updated_at:new Date().toISOString()});
  return fetchMyDistributorWorkspace(session);
}
export async function uploadDistributorLogo(session:AuthSession,accountId:string,file:File){
  if(!["image/png","image/jpeg","image/webp"].includes(file.type))throw new Error("Upload a PNG, JPG or WebP image.");
  if(file.size>2*1024*1024)throw new Error("Logo must be 2 MB or smaller.");
  const activeSession=session.expires_at<=Math.floor(Date.now()/1000)+60?await loadAuthSession():session;
  if(!activeSession)throw new Error("Your session has expired. Please sign in again.");
  const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
  const path=accountId+"/logo-"+Date.now()+"."+ext;
  const response=await fetch("https://kbpxncgwevpyynyfqaxo.supabase.co/storage/v1/object/distributor-logos/"+path,{
    method:"POST",
    headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+activeSession.access_token,"Content-Type":file.type,"x-upsert":"true"},
    body:file
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.message||data.error||"Logo upload failed. Please try again.");
  const url="https://kbpxncgwevpyynyfqaxo.supabase.co/storage/v1/object/public/distributor-logos/"+path;
  await apiRequest("distributor_public_profiles?account_id=eq."+encodeURIComponent(accountId),session,"PATCH",{logo_url:url,updated_at:new Date().toISOString()});
  return url;
}
const DISTRIBUTOR_DIRECTORY_FIELDS:Record<"company"|"division"|"brand"|"product",string>={
  company:"id,name,verification_status,is_published",
  division:"id,name,company_id,subsidiary_company_id,verification_status,is_published,companies(name)",
  brand:"id,name,company_id,division_id,subsidiary_company_id,verification_status,is_published,companies(name),divisions(name)",
  product:"id,name,company_id,division_id,brand_id,subsidiary_company_id,verification_status,is_published,composition,strength_text,dosage_form,companies(name),divisions(name),brands(name)"
};
const distributorDirectoryTable=(scope:"company"|"division"|"brand"|"product")=>scope==="company"?"companies":scope==="division"?"divisions":scope==="brand"?"brands":"products";
async function searchDistributorProductsAcrossCompanies(session:AuthSession,term:string){
  const hits=await searchPublicProducts(term);
  const ids=[...new Set((Array.isArray(hits)?hits:[]).map((row:any)=>String(row.id||"")).filter(Boolean))];
  if(!ids.length)return [];
  const filter="("+ids.map(id=>encodeURIComponent(id)).join(",")+")";
  const rows=await apiRequest("products?select="+DISTRIBUTOR_DIRECTORY_FIELDS.product+"&id=in."+filter+"&is_published=eq.true&order=name.asc&limit=1000",session);
  const byId=new Map((Array.isArray(rows)?rows:[]).map((row:any)=>[String(row.id),row]));
  return ids.map(id=>byId.get(id)).filter(Boolean);
}
export async function searchDistributorDirectory(session:AuthSession,scope:"company"|"division"|"brand"|"product",term:string){
  const clean=term.trim();
  if(clean.length<2)return [];
  if(scope==="product")return searchDistributorProductsAcrossCompanies(session,clean);
  const pattern="*"+encodeURIComponent(clean)+"*";
  return apiRequest(distributorDirectoryTable(scope)+"?select="+DISTRIBUTOR_DIRECTORY_FIELDS[scope]+"&is_published=eq.true&name=ilike."+pattern+"&order=name.asc&limit=30",session);
}
export async function searchDistributorDirectoryBatch(session:AuthSession,scope:"company"|"division"|"brand"|"product",terms:string[]){
  const clean=[...new Set(terms.map(value=>value.trim()).filter(value=>value.length>=2))];
  if(!clean.length)return [];
  if(scope==="product"){
    const output:any[]=[];
    for(let i=0;i<clean.length;i+=8){
      const chunk=clean.slice(i,i+8);
      const results=await Promise.all(chunk.map(term=>searchDistributorProductsAcrossCompanies(session,term).catch(()=>[])));
      results.forEach(rows=>{if(Array.isArray(rows))output.push(...rows);});
    }
    return [...new Map(output.map((row:any)=>[String(row.id),row])).values()];
  }
  const clauses=clean.map(value=>"name.ilike.*"+value.replace(/[,*()]/g," ").trim()+"*").filter(value=>!value.endsWith("**"));
  if(!clauses.length)return [];
  const expression=encodeURIComponent("("+clauses.join(",")+")");
  return apiRequest(distributorDirectoryTable(scope)+"?select="+DISTRIBUTOR_DIRECTORY_FIELDS[scope]+"&is_published=eq.true&or="+expression+"&order=name.asc&limit=1000",session);
}
export async function submitMyDistributorClaim(session:AuthSession,accountId:string,scope:"company"|"division"|"brand"|"product",name:string,parentName:string,linked:Record<string,string|null>={}){
  const existing=await apiRequest("distributorship_claims?select=id,scope,requested_name,requested_parent_name,company_id,division_id,brand_id,product_id,status&account_id=eq."+encodeURIComponent(accountId)+"&status=neq.withdrawn",session);
  const scopeColumn=scope+"_id";
  const targetId=linked[scopeColumn]||null;
  const duplicate=(existing||[]).some((row:any)=>{
    if(row.scope!==scope)return false;
    const existingId=row[scopeColumn]||null;
    if(targetId&&existingId)return targetId===existingId;
    return String(row.requested_name||"").trim().toLowerCase()===name.trim().toLowerCase()
      &&String(row.requested_parent_name||"").trim().toLowerCase()===parentName.trim().toLowerCase();
  });
  if(duplicate)throw new Error("This distributorship is already in your list or awaiting review.");
  const scopedLinks={company_id:null as string|null,division_id:null as string|null,brand_id:null as string|null,product_id:null as string|null};
  if(targetId)scopedLinks[scopeColumn as keyof typeof scopedLinks]=targetId;
  return apiRequest("distributorship_claims",session,"POST",{
    account_id:accountId,scope,requested_name:name.trim(),requested_parent_name:parentName.trim()||null,
    ...scopedLinks,submitted_by:session.user.id,status:"pending"
  });
}
export async function submitDirectoryEntryProposal(session:AuthSession,accountId:string,payload:{entity_type:"company"|"division"|"brand"|"product";name:string;parent_name:string;details:Record<string,unknown>}){
  const name=payload.name.trim();
  if(name.length<2)throw new Error("Enter a name with at least 2 characters.");
  const existing=await apiRequest("directory_entry_proposals?select=id,name,entity_type,parent_name,status&account_id=eq."+encodeURIComponent(accountId)+"&status=in.(pending,approved,correction_requested)",session);
  const duplicate=(existing||[]).some((row:any)=>row.entity_type===payload.entity_type&&String(row.name||"").trim().toLowerCase()===name.toLowerCase()&&String(row.parent_name||"").trim().toLowerCase()===payload.parent_name.trim().toLowerCase());
  if(duplicate)throw new Error("A matching proposal is already in your submissions.");
  return apiRequest("directory_entry_proposals",session,"POST",{account_id:accountId,submitted_by:session.user.id,entity_type:payload.entity_type,name,parent_name:payload.parent_name.trim()||null,details:payload.details,status:"pending"},"return=representation");
}
export async function fetchMyDirectoryEntryProposals(session:AuthSession,accountId:string){
  return apiRequest("directory_entry_proposals?select=id,entity_type,name,parent_name,status,admin_note,submitted_at&account_id=eq."+encodeURIComponent(accountId)+"&order=submitted_at.desc&limit=100",session);
}
export async function fetchAdminDirectoryProposals(session:AuthSession){
  return apiRequest("directory_entry_proposals?select=id,account_id,entity_type,name,parent_name,details,status,admin_note,submitted_at,distributor_accounts(legal_business_name,login_email,business_city_name,business_district_name,business_state_name)&status=in.(pending,correction_requested)&order=submitted_at.asc&limit=500",session);
}
export async function reviewAdminDirectoryProposal(session:AuthSession,id:string,decision:"approved"|"rejected"|"correction_requested",note:string){
  return apiRequest("directory_entry_proposals?id=eq."+encodeURIComponent(id),session,"PATCH",{status:decision,admin_note:note.trim()||null,reviewed_at:new Date().toISOString(),reviewed_by:session.user.id},"return=representation");
}
export async function withdrawMyDistributorClaim(session:AuthSession,claimId:string){
  return apiRequest("distributorship_claims?id=eq."+encodeURIComponent(claimId),session,"PATCH",{status:"withdrawn"});
}
export async function lookupPostalPincode(pincode:string){
  const pin=pincode.trim();
  if(!/^\d{6}$/.test(pin))throw new Error("Enter a valid six-digit PIN code.");
  const url=SUPABASE_URL+"/rest/v1/postal_pincode_directory?select=pincode,district_name,state_name,mapping_status&pincode=eq."+encodeURIComponent(pin)+"&order=district_name.asc&limit=20";
  let response:Response|null=null;
  // The complete India PIN reference is stored in Pharma Grid's own database.
  // Retry one transient gateway/network failure; registration does not depend
  // on the availability of India Post or a third-party lookup service.
  for(let attempt=0;attempt<2;attempt++){
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),12000);
    try{
      response=await fetch(url,{method:"GET",cache:"no-store",signal:controller.signal,headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Accept:"application/json"}});
      window.clearTimeout(timeout);
      if(response.ok||response.status<500)break;
    }catch{
      window.clearTimeout(timeout);
    }
    if(attempt===0)await new Promise(resolve=>window.setTimeout(resolve,350));
  }
  if(!response)throw new Error("The Pharma Grid PIN directory could not be reached after retry. Check your internet connection and retry; no external India Post API is required.");
  const payload=await response.json().catch(()=>null);
  if(!response.ok){
    const detail=payload?.message||payload?.details||payload?.hint;
    throw new Error("Pharma Grid PIN directory request failed (HTTP "+response.status+"). "+(detail||"Please retry. If this continues, the administrator should check Supabase Data API availability."));
  }
  if(!Array.isArray(payload)||payload.length===0)throw new Error("This six-digit PIN is not present in the Pharma Grid postal reference dataset. Ask an administrator to add or correct the postal record.");
  const locations=[...new Map(payload.map((row:any)=>{
    const districtName=String(row.district_name||"").trim();
    const stateName=String(row.state_name||"").trim();
    return [districtName.toLocaleLowerCase()+"|"+stateName.toLocaleLowerCase(),{districtName,stateName,mappingStatus:String(row.mapping_status||"")}];
  })).values()];
  if(locations.length!==1||locations.some((row:any)=>row.mappingStatus==="ambiguous")){
    throw new Error("This PIN code maps to more than one district or state in the postal reference dataset. It needs administrator review before it can be used.");
  }
  const districtName=locations[0].districtName;
  const stateName=locations[0].stateName;
  if(!districtName||!stateName)throw new Error("The Pharma Grid postal reference contains incomplete district or state details for this PIN.");
  return {pincode:pin,districtName,stateName};
}
async function resolvePostalPincode(pincode:string){
  const result=await lookupPostalPincode(pincode);
  return {...result,cached:true};
}
export async function addMyDistributorServiceArea(session:AuthSession,accountId:string,pincode:string){
  const resolved=await resolvePostalPincode(pincode);
  const known=await apiRequest("location_pincodes?select=pincode,district_id,state_id&pincode=eq."+encodeURIComponent(resolved.pincode),session).catch(()=>[]);
  const location=Array.isArray(known)?known[0]||{}:{};
  return apiRequest("distributor_service_areas",session,"POST",{
    account_id:accountId,pincode:resolved.pincode,district_id:location.district_id||null,state_id:location.state_id||null,
    district_name:resolved.districtName,state_name:resolved.stateName,coverage_scope:"pincode",verification_status:"self_declared"
  });
}
export async function fetchVerifiedServiceAreaDistricts(session:AuthSession):Promise<Array<{district_name:string;state_name:string;pincode_count:number}>>{
 const rows=await apiRequest("rpc/list_verified_service_area_districts",session,"POST",{});
 return Array.isArray(rows)?rows:[];
}
export async function addMyDistributorServiceDistrict(session:AuthSession,accountId:string,districtName:string,stateName:string){
 const lookup=()=>apiRequest("distributor_service_areas?select=id,account_id,district_name,state_name,coverage_scope,verification_status&account_id=eq."+encodeURIComponent(accountId)+"&coverage_scope=eq.district&district_name=ilike."+encodeURIComponent(districtName)+"&state_name=ilike."+encodeURIComponent(stateName),session);
 const existing=await lookup();
 if(Array.isArray(existing)&&existing.length)return {...existing[0],already_exists:true};
 try{
  return await apiRequest("distributor_service_areas",session,"POST",{account_id:accountId,pincode:null,district_name:districtName,state_name:stateName,verification_status:"self_declared",coverage_scope:"district"});
 }catch(error){
  // Concurrent clicks or a retry after a network timeout can race the unique
  // district index. Return the existing row instead of surfacing a SQL error.
  const afterConflict=await lookup().catch(()=>[]);
  if(Array.isArray(afterConflict)&&afterConflict.length)return {...afterConflict[0],already_exists:true};
  throw error;
 }
}
export async function removeMyDistributorServiceArea(session:AuthSession,id:string){
  return apiRequest("distributor_service_areas?id=eq."+encodeURIComponent(id),session,"DELETE");
}

async function fetchSponsoredAccountIds():Promise<Set<string>>{
  try{const rows=await apiRequest("rpc/list_active_sponsored_distributors",publicReadSession,"POST",{});return new Set((Array.isArray(rows)?rows:[]).map((row:any)=>String(row.account_id)));}catch{return new Set<string>();}
}
export async function fetchPublicProductDistributors(productIds:string[]){
  if(!productIds.length)return [];
  const data=await apiRequest("rpc/get_public_product_distributors",publicReadSession,"POST",{p_product_ids:productIds.slice(0,100)});
  const sponsored=await fetchSponsoredAccountIds();
  return Array.isArray(data)?data.map((row:any)=>({...row,is_sponsored:sponsored.has(String(row.account_id))})).sort((a:any,b:any)=>Number(Boolean(b.is_sponsored))-Number(Boolean(a.is_sponsored))):[];
}
export async function trackDistributorEvent(accountId:string,eventType:"profile_view"|"search_impression"|"product_click"|"call_click"|"whatsapp_click"|"email_click"|"copy_click"|"contact_reveal",productId?:string){
  const response=await fetch("https://kbpxncgwevpyynyfqaxo.supabase.co/rest/v1/rpc/record_public_distributor_analytics",{
    method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+SUPABASE_PUBLISHABLE_KEY,"Content-Type":"application/json"},keepalive:true,
    body:JSON.stringify({p_account_id:accountId,p_event_type:eventType,p_product_id:productId||null})
  });
  if(!response.ok)throw new Error("Analytics event could not be recorded.");
}


export type DistributorSupportRequest = {id:string;account_id:string;subject:string;category:string;message:string;status:"pending"|"in_progress"|"resolved"|"closed";admin_note:string|null;created_at:string;updated_at:string;resolved_at:string|null};
export async function submitMyDistributorSupportRequest(session:AuthSession,accountId:string,subject:string,category:string,message:string){
  return apiRequest("rpc/submit_distributor_support_request",session,"POST",{p_account_id:accountId,p_subject:subject,p_category:category,p_message:message});
}
export async function fetchMyDistributorSupportRequests(session:AuthSession,accountId:string):Promise<DistributorSupportRequest[]>{
  const rows=await apiRequest("rpc/list_my_distributor_support_requests",session,"POST",{p_account_id:accountId});
  return Array.isArray(rows)?rows:[];
}
export async function fetchAdminDistributorSupportRequests(session:AuthSession,status:string|null="pending"):Promise<DistributorSupportRequest[]>{
  const rows=await apiRequest("rpc/admin_list_distributor_support_requests",session,"POST",{p_status:status});
  return Array.isArray(rows)?rows:[];
}
export async function reviewAdminDistributorSupportRequest(session:AuthSession,id:string,status:string,note:string){
  return apiRequest("rpc/admin_review_distributor_support_request",session,"POST",{p_request_id:id,p_status:status,p_admin_note:note||null});
}

export async function notifyPharmaGridEmail(session:AuthSession,payload:{event:"registration_received"|"account_review"|"claim_review";account_id?:string;claim_id?:string;decision?:"approved"|"rejected"|"correction_requested"|"suspended";note?:string}){
  const activeSession=session.expires_at<=Math.floor(Date.now()/1000)+60?await loadAuthSession():session;
  if(!activeSession)throw new Error("Your session has expired. Sign in again.");
  const response=await fetch(`https://kbpxncgwevpyynyfqaxo.supabase.co/functions/v1/send-pharma-notification`,{
    method:"POST",
    headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`,"Content-Type":"application/json"},
    body:JSON.stringify(payload)
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"The notification email could not be sent.");
  return data;
}
export type PublicLocationState={id:string;name:string};
export type PublicLocationDistrict={id:string;name:string;state_id:string};
export type PublicLocationCity={id:string;name:string;district_id:string};
export async function fetchPublicLocationOptions():Promise<{states:PublicLocationState[];districts:PublicLocationDistrict[];cities:PublicLocationCity[]}>{
  const options=await apiRequest("rpc/get_public_location_options",publicReadSession,"POST",{});
  return {
    states:Array.isArray(options?.states)?options.states:[],
    districts:Array.isArray(options?.districts)?options.districts:[],
    cities:Array.isArray(options?.cities)?options.cities:[]
  };
}
export type AdminDistributorLocation={id:string;name:string;district_id:string;district_name:string;state_id:string;state_name:string};
export async function fetchAdminDistributorLocations(session:AuthSession):Promise<AdminDistributorLocation[]>{
  const [cities,districts,states]=await Promise.all([
    apiRequest("location_cities?select=id,name,district_id&is_verified=eq.true&order=name.asc&limit=20000",session),
    apiRequest("location_districts?select=id,name,state_id&order=name.asc&limit=5000",session),
    apiRequest("location_states?select=id,name&is_active=eq.true&order=name.asc&limit=100",session)
  ]);
  return (cities||[]).map((city:any)=>{const district=(districts||[]).find((item:any)=>item.id===city.district_id);const state=(states||[]).find((item:any)=>item.id===district?.state_id);return district&&state?{id:city.id,name:city.name,district_id:district.id,district_name:district.name,state_id:state.id,state_name:state.name}:null;}).filter(Boolean) as AdminDistributorLocation[];
}
export async function fetchAdminDistributors(session:AuthSession){
  const fetchAll=async(path:string)=>{
    const rows:any[]=[];let offset=0;const pageSize=1000;
    while(true){
      const page=await apiRequest(path+"&limit="+pageSize+"&offset="+offset,session);
      if(!Array.isArray(page))throw new Error("Distributor directory returned an invalid record list.");
      rows.push(...page);if(page.length<pageSize)break;offset+=page.length;
    }
    return rows;
  };
  const [accounts,profiles,memberships]=await Promise.all([
    fetchAll("distributor_accounts?select=id,legal_business_name,gstin,drug_license_number,contact_person,login_email,contact_mobile,business_address,business_pincode,city_id,district_id,state_id,account_status,business_city_name,business_district_name,business_state_name,created_at&order=legal_business_name.asc,id.asc"),
    fetchAll("distributor_public_profiles?select=account_id,public_whatsapp,public_phone,public_email,public_address&order=account_id.asc"),
    fetchAll("distributor_memberships?select=account_id,membership_status,created_at&order=created_at.desc")
  ]);
  const byAccount=new Map<string,any>((profiles||[]).map((profile:any)=>[profile.account_id,profile] as [string,any]));
  const membershipByAccount=new Map<string,{status:string;created_at:string|null}>();
  for(const membership of memberships||[]) if(!membershipByAccount.has(membership.account_id)) membershipByAccount.set(membership.account_id,{status:membership.membership_status,created_at:membership.created_at||null});
  return (accounts||[]).map((account:any)=>{const membership=membershipByAccount.get(account.id);return {...account,...(byAccount.get(account.id)||{}),login_status:membership?.status||"not_invited",invitation_sent_at:membership?.status==="invited"?membership.created_at:null};});
}
export async function fetchAdminDistributorImportRows(session:AuthSession){
  const rows:any[]=[];let offset=0;const pageSize=500;
  while(true){
    const page=await apiRequest("distributor_import_staged_rows?select=id,batch_id,source_row_number,distributor_name,source_email,source_mobile,source_city,source_district,source_state,source_pincode,raw_record,missing_required_fields,duplicate_mobile_flag,import_status,linked_account_id,created_at&order=source_row_number.asc&limit="+pageSize+"&offset="+offset,session);
    if(!Array.isArray(page))throw new Error("Distributor import queue returned an invalid record list.");
    rows.push(...page);if(page.length<pageSize)break;offset+=page.length;
  }
  return rows;
}
export async function updateAdminDistributorImportRow(session:AuthSession,id:string,payload:Record<string,unknown>){
  if(!id)throw new Error("Select an imported distributor record before editing.");
  const updated=await apiRequest("distributor_import_staged_rows?id=eq."+encodeURIComponent(id),session,"PATCH",payload,"return=representation");
  if(!Array.isArray(updated)||!updated[0]?.id)throw new Error("Imported distributor details were not saved.");
  return updated[0];
}
export async function fetchAdminDistributor360(session:AuthSession,accountId:string){
  if(!accountId)throw new Error("Select a distributor to open its management profile.");
  const [accounts,profiles,applications,claims,serviceAreas,analyticsEvents,auditEvents,memberships,sponsorships,documents,communications]=await Promise.all([
    apiRequest("distributor_accounts?select=id,legal_business_name,gstin,drug_license_number,contact_person,login_email,contact_mobile,business_address,business_pincode,city_id,district_id,state_id,account_status,review_note,documents_pending,documents_due_at,approval_basis,submitted_at,reviewed_at,created_at,updated_at,created_by,business_city_name,business_district_name,business_state_name&id=eq."+encodeURIComponent(accountId),session),
    apiRequest("distributor_public_profiles?select=account_id,display_name,public_phone,public_whatsapp,public_email,public_address,city_name,district_name,state_name,website_url,logo_url,business_description,public_listing_enabled,updated_at&account_id=eq."+encodeURIComponent(accountId),session),
    apiRequest("distributor_applications?select=id,status,submitted_at,reviewed_at,review_note&account_id=eq."+encodeURIComponent(accountId)+"&order=submitted_at.desc",session),
    apiRequest("distributorship_claims?select=id,scope,company_id,division_id,brand_id,product_id,requested_name,requested_parent_name,status,submitted_at,reviewed_at,review_note,city_id&account_id=eq."+encodeURIComponent(accountId)+"&order=submitted_at.desc",session),
    apiRequest("distributor_service_areas?select=id,pincode,district_name,state_name,coverage_scope,verification_status,review_note,reviewed_at,created_at,updated_at&account_id=eq."+encodeURIComponent(accountId)+"&order=pincode.asc",session),
    apiRequest("distributor_analytics_events?select=event_type,created_at,product_id&account_id=eq."+encodeURIComponent(accountId)+"&created_at=gte."+encodeURIComponent(new Date(Date.now()-30*86400000).toISOString())+"&order=created_at.desc&limit=1000",session),
    apiRequest("audit_events?select=id,actor_user_id,entity_type,entity_id,action,details,created_at&account_id=eq."+encodeURIComponent(accountId)+"&order=created_at.desc&limit=200",session),
    apiRequest("distributor_memberships?select=user_id,member_role,membership_status,created_at&account_id=eq."+encodeURIComponent(accountId)+"&order=created_at.asc",session),
    apiRequest("rpc/admin_list_distributor_sponsorships",session,"POST",{}),
    apiRequest("distributor_documents?select=id,document_type,document_label,document_number,original_filename,mime_type,file_size,expires_on,verification_status,uploaded_by,uploaded_at,reviewed_by,reviewed_at,review_note&account_id=eq."+encodeURIComponent(accountId)+"&order=uploaded_at.desc",session),
    apiRequest("rpc/admin_list_distributor_communications",session,"POST",{p_account_id:accountId})
  ]);
  const claimRows=Array.isArray(claims)?claims:[];
  const enrichedClaims=await enrichAdminClaimRows(session,claimRows);
  const activeSponsorships=(Array.isArray(sponsorships)?sponsorships:[]).filter((row:any)=>row.account_id===accountId);
  return {
    account:Array.isArray(accounts)?accounts[0]||null:null,
    profile:Array.isArray(profiles)?profiles[0]||null:null,
    applications:Array.isArray(applications)?applications:[],
    claims:enrichedClaims,
    serviceAreas:Array.isArray(serviceAreas)?serviceAreas:[],
    analyticsEvents:Array.isArray(analyticsEvents)?analyticsEvents:[],
    auditEvents:Array.isArray(auditEvents)?auditEvents:[],
    memberships:Array.isArray(memberships)?memberships:[],
    sponsorships:activeSponsorships,
    documents:Array.isArray(documents)?documents:[],
    communications:Array.isArray(communications)?communications:[]
  };
}
export async function uploadAdminDistributorDocument(session:AuthSession,accountId:string,file:File,metadata:{documentType:"gst_certificate"|"drug_licence"|"other";documentLabel:string;documentNumber:string;expiresOn:string}){
  const allowed=["application/pdf","image/jpeg","image/png","image/webp"];
  if(!allowed.includes(file.type))throw new Error("Upload a PDF, JPG, PNG or WebP document.");
  if(file.size<=0||file.size>10*1024*1024)throw new Error("Document must be between 1 byte and 10 MB.");
  if(!accountId)throw new Error("Select a distributor first.");
  const activeSession=session.expires_at<=Math.floor(Date.now()/1000)+60?await loadAuthSession():session;
  if(!activeSession)throw new Error("Your session has expired. Please sign in again.");
  const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"document";
  const path=accountId+"/"+Date.now()+"-"+safeName;
  const upload=await fetch(SUPABASE_URL+"/storage/v1/object/distributor-documents/"+path,{
    method:"POST",
    headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+activeSession.access_token,"Content-Type":file.type},
    body:file
  });
  const uploadData=await upload.json().catch(()=>({}));
  if(!upload.ok)throw new Error(uploadData.message||uploadData.error||"Private document upload failed.");
  try{
    const saved=await apiRequest("distributor_documents",activeSession,"POST",{
      account_id:accountId,document_type:metadata.documentType,document_label:metadata.documentLabel.trim()||null,
      document_number:metadata.documentNumber.trim()||null,original_filename:file.name,object_path:path,
      mime_type:file.type,file_size:file.size,expires_on:metadata.expiresOn||null,
      uploaded_by:activeSession.user.id
    },"return=representation");
    return Array.isArray(saved)?saved[0]:saved;
  }catch(error){
    await fetch(SUPABASE_URL+"/storage/v1/object/distributor-documents/"+path,{
      method:"DELETE",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+activeSession.access_token}
    }).catch(()=>undefined);
    throw error;
  }
}
export async function createAdminDistributorDocumentUrl(session:AuthSession,documentId:string){
  const rows=await apiRequest("distributor_documents?select=object_path&id=eq."+encodeURIComponent(documentId),session);
  const path=Array.isArray(rows)?rows[0]?.object_path:null;
  if(!path)throw new Error("Document record not found.");
  const activeSession=session.expires_at<=Math.floor(Date.now()/1000)+60?await loadAuthSession():session;
  if(!activeSession)throw new Error("Your session has expired. Please sign in again.");
  const response=await fetch(SUPABASE_URL+"/storage/v1/object/sign/distributor-documents/"+path,{
    method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+activeSession.access_token,"Content-Type":"application/json"},
    body:JSON.stringify({expiresIn:300})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.message||data.error||"Could not create a secure document link.");
  const signed=data.signedURL||data.signedUrl;
  if(!signed)throw new Error("Storage did not return a signed document link.");
  return signed.startsWith("http")?signed:SUPABASE_URL+"/storage/v1"+(signed.startsWith("/")?signed:"/"+signed);
}
export async function reviewAdminDistributorDocument(session:AuthSession,documentId:string,status:"pending"|"verified"|"rejected"|"expired",note:string,expiresOn:string){
  if(!documentId)throw new Error("Select a document to review.");
  return apiRequest("rpc/admin_review_distributor_document",session,"POST",{
    p_document_id:documentId,p_decision:status,p_note:note.trim()||null,p_expires_on:expiresOn||null
  });
}
export async function createAdminDistributor(session:AuthSession,account:Record<string,unknown>,profile:Record<string,unknown>){
  const created=await apiRequest("distributor_accounts",session,"POST",{...account,account_status:"pending",created_by:session.user.id},"return=representation");
  const row=Array.isArray(created)?created[0]:created;
  if(!row?.id)throw new Error("The distributor account was not created.");
  try{
    await apiRequest("distributor_public_profiles",session,"POST",{...profile,account_id:row.id},"return=representation");
    if(account.account_status==="approved")await apiRequest("rpc/admin_review_distributor_account",session,"POST",{p_account_id:row.id,p_decision:"approved",p_note:null});
    return row;
  }catch(error){
    try{await apiRequest("distributor_accounts?id=eq."+encodeURIComponent(row.id),session,"DELETE",undefined,"return=representation");}catch{}
    throw error;
  }
}
export async function updateAdminDistributor(session:AuthSession,id:string,account:Record<string,unknown>,profile:Record<string,unknown>){
  if(!id)throw new Error("Select a distributor before editing.");
  const updated=await apiRequest("rpc/admin_update_distributor",session,"POST",{p_account_id:id,p_account:account,p_profile:profile});
  if(!updated?.id)throw new Error("Distributor business details were not updated.");
  return updated;
}
export async function deleteAdminDistributor(session:AuthSession,id:string){
  if(!id)throw new Error("Select a distributor before deleting.");
  const deleted=await apiRequest("distributor_accounts?id=eq."+encodeURIComponent(id),session,"DELETE",undefined,"return=representation");
  if(!Array.isArray(deleted)||deleted.length===0)throw new Error("No distributor was deleted. Confirm Admin access and check whether this record still exists.");
  return deleted[0];
}

async function enrichAdminClaimRows(session:AuthSession,claimRows:any[]){
  if(!claimRows.length)return claimRows;
  const ids=(key:string,rows:any[]=claimRows)=>Array.from(new Set(rows.map((row:any)=>row[key]).filter((value:any)=>typeof value==="string"&&value.length>0)));
  const filter=(values:string[])=>values.length?"("+values.map(value=>encodeURIComponent(value)).join(",")+")":"";
  const productIds=ids("product_id");
  const products=productIds.length?await apiRequest("products?select=id,name,company_id,subsidiary_company_id,division_id,brand_id,strength_text,strength_value,strength_unit,dosage_form,release_type,composition,product_variant,verification_status,is_published&id=in."+filter(productIds),session):[];
  const brandIds=Array.from(new Set([...ids("brand_id"),...ids("brand_id",products||[])]));
  const brands=brandIds.length?await apiRequest("brands?select=id,name,company_id,division_id,verification_status,is_published&id=in."+filter(brandIds),session):[];
  const divisionIds=Array.from(new Set([...ids("division_id"),...ids("division_id",products||[]),...ids("division_id",brands||[])]));
  const divisions=divisionIds.length?await apiRequest("divisions?select=id,name,company_id,subsidiary_company_id,verification_status,is_published&id=in."+filter(divisionIds),session):[];
  const subsidiaryIds=Array.from(new Set([...ids("subsidiary_company_id",products||[]),...ids("subsidiary_company_id",divisions||[])]));
  const companyIds=Array.from(new Set([...ids("company_id"),...ids("company_id",products||[]),...ids("company_id",divisions||[]),...ids("company_id",brands||[])]));
  const [companies,subsidiaries]=await Promise.all([
    companyIds.length?apiRequest("companies?select=id,name,verification_status,is_published&id=in."+filter(companyIds),session):Promise.resolve([]),
    subsidiaryIds.length?apiRequest("subsidiary_companies?select=id,name,parent_company_id&id=in."+filter(subsidiaryIds),session):Promise.resolve([])
  ]);
  const byId=(rows:any[])=>new Map((Array.isArray(rows)?rows:[]).map((row:any)=>[row.id,row]));
  const productMap=byId(products||[]),divisionMap=byId(divisions||[]),brandMap=byId(brands||[]),companyMap=byId(companies||[]),subsidiaryMap=byId(subsidiaries||[]);
  return claimRows.map((row:any)=>{
    const product=productMap.get(row.product_id);
    const brand=brandMap.get(row.brand_id||product?.brand_id);
    const division=divisionMap.get(row.division_id||product?.division_id||brand?.division_id);
    const subsidiaryId=product?.subsidiary_company_id||division?.subsidiary_company_id||null;
    const subsidiary=subsidiaryMap.get(subsidiaryId);
    const companyId=row.scope==="product"?(product?.company_id||subsidiary?.parent_company_id||null):
      row.scope==="division"?(division?.company_id||subsidiary?.parent_company_id||null):
      row.scope==="brand"?(brand?.company_id||division?.company_id||subsidiary?.parent_company_id||null):row.company_id;
    const company=companyMap.get(companyId);
    const master=row.scope==="product"?product:row.scope==="division"?division:row.scope==="brand"?brand:company;
    return {
      ...row,canonical_name:master?.name||"",canonical_company_id:companyId||null,
      canonical_company_name:company?.name||"",canonical_subsidiary_company_name:subsidiary?.name||"",
      canonical_division_name:division?.name||"",canonical_brand_name:brand?.name||"",
      canonical_strength_text:product?.strength_text||((product?.strength_value!==null&&product?.strength_value!==undefined)?String(product.strength_value)+" "+(product.strength_unit||""):""),
      canonical_dosage_form:product?.dosage_form||"",canonical_release_type:product?.release_type||"",
      canonical_composition:product?.composition||"",canonical_product_variant:product?.product_variant||"",
      canonical_verification_status:master?.verification_status||"",
      canonical_is_published:master?.is_published===true,
      company_name:company?.name||"",division_name:division?.name||"",brand_name:brand?.name||"",product_name:product?.name||""
    };
  });
}

export async function fetchAdminQueue(session:AuthSession,kind:"applications"|"claims"){
  const path=kind==="applications"
    ?"distributor_applications?select=id,account_id,status,submitted_at,distributor_accounts(legal_business_name,gstin,drug_license_number,contact_person,contact_mobile,login_email,business_address,business_pincode,business_city_name,business_district_name,business_state_name,account_status)&status=in.(pending,correction_requested)&order=submitted_at.desc"
    :"distributorship_claims?select=id,account_id,scope,company_id,division_id,brand_id,product_id,requested_name,requested_parent_name,status,submitted_at,distributor_accounts(legal_business_name,business_city_name,business_district_name,business_state_name,account_status),location_cities(name)&status=eq.pending&distributor_accounts.account_status=eq.approved&order=submitted_at.desc";
  const rows=await apiRequest(path,session);
  return kind==="claims"?enrichAdminClaimRows(session,Array.isArray(rows)?rows:[]):rows;
}

export async function fetchProductMatchingData(session:AuthSession){
  const claims=await apiRequest("distributorship_claims?select=id,account_id,scope,company_id,division_id,brand_id,product_id,requested_name,requested_parent_name,status,submitted_at,distributor_accounts(legal_business_name,business_city_name,business_district_name,business_state_name,account_status)&scope=eq.product&status=eq.pending&order=submitted_at.asc&limit=500",session);
  const [allCompanies,subsidiaries]=await Promise.all([
    apiRequest("companies?select=id,name,normalized_name&limit=3000",session),
    apiRequest("subsidiary_companies?select=id,name,parent_company_id&limit=3000",session)
  ]);
  const companyNames=new Map((allCompanies||[]).map((c:any)=>[c.id,c.name]));
  const companies=[
    ...(allCompanies||[]).map((c:any)=>({...c,entity_type:"company"})),
    ...(subsidiaries||[]).map((s:any)=>({...s,normalized_name:s.name,entity_type:"subsidiary",parent_company_name:companyNames.get(s.parent_company_id)||""}))
  ];
  const unlinkedClaims=(claims||[]).filter((c:any)=>!c.product_id);
  const matchInput=unlinkedClaims.map((claim:any,index:number)=>({
    row_number:index+1,
    product_name:claim.requested_name,
    company_name:String(claim.requested_parent_name||"").split("·")[0].trim()
  }));
  const matchRows=matchInput.length?await apiRequest("rpc/admin_match_distributor_catalogue_rows",session,"POST",{
    p_rows:matchInput,p_limit_per_row:30,p_search_all_companies:true
  }):[];
  const candidateIdsByClaim:Record<string,string[]>={};
  const productMap=new Map<string,any>();
  for(const matchRow of matchRows||[]){
    const claim=unlinkedClaims[Number(matchRow.row_number)-1];
    if(!claim)continue;
    const candidateRows=Array.isArray(matchRow.candidates)?matchRow.candidates:[];
    candidateIdsByClaim[claim.id]=candidateRows.map((c:any)=>String(c.product_id||c.id)).filter(Boolean);
    for(const candidate of candidateRows){
      const id=String(candidate.product_id||candidate.id||"");
      if(!id)continue;
      productMap.set(id,{
        id,name:candidate.product_name,company_id:candidate.company_id,
        subsidiary_company_id:candidate.subsidiary_company_id,division_id:candidate.division_id,brand_id:candidate.brand_id,
        company_name:candidate.company_name||"",subsidiary_company_name:candidate.subsidiary_company_name||"",
        strength_text:candidate.strength_text||"",strength_value:candidate.strength_value,strength_unit:candidate.strength_unit||"",
        dosage_form:candidate.dosage_form||"",release_type:candidate.release_type||"",composition:candidate.composition||"",
        product_variant:candidate.product_variant||"",verification_status:candidate.verification_status||"unverified",
        pack_variants:Array.isArray(candidate.pack_variants)?candidate.pack_variants:[]
      });
    }
  }
  const products=[...productMap.values()];
  const productIds=products.map((p:any)=>p.id);
  const aliases=productIds.length?await apiRequest("product_aliases?select=id,product_id,company_id,alias_name,normalized_alias&verification_status=eq.verified&product_id=in.("+productIds.join(",")+")&limit=10000",session):[];
  const claimIds=(claims||[]).map((c:any)=>c.id);
  const reviews=claimIds.length?await apiRequest("product_match_reviews?select=id,claim_id,candidate_product_id,submitted_product_name,match_level,confidence,match_reason,status,admin_note,created_at,reviewed_at&claim_id=in.("+claimIds.join(",")+")&limit=10000",session):[];
  return {claims:claims||[],companies,products,aliases:aliases||[],reviews:reviews||[],candidateIdsByClaim};
}
export async function saveProductMatchReviews(session:AuthSession,rows:Array<Record<string,unknown>>){
  if(!rows.length)return [];
  return apiRequest("product_match_reviews?on_conflict=claim_id,candidate_product_id,match_level",session,"POST",rows,"resolution=ignore-duplicates,return=representation");
}
export async function reviewProductMatch(session:AuthSession,reviewId:string,decision:"approved_match"|"marked_separate"|"correction_requested"|"dismissed",note:string,addAlias:boolean){
  return apiRequest("rpc/admin_review_product_match",session,"POST",{p_review_id:reviewId,p_decision:decision,p_note:note||null,p_add_alias:addAlias});
}
export async function reviewAdminItem(session:AuthSession,kind:"applications"|"claims",id:string,decision:"approved"|"rejected"|"correction_requested",note:string,independentVerificationOverride=false){
  const fn=kind==="applications"?"admin_review_distributor_account":"admin_review_distributorship_claim";
  const idKey=kind==="applications"?"p_account_id":"p_claim_id";
  return apiRequest(`rpc/${fn}`,session,"POST",{[idKey]:id,p_decision:decision,p_note:note||null,...(kind==="applications"?{p_independent_verification_override:independentVerificationOverride}:{})});
}
export async function linkAdminDistributorshipClaim(session:AuthSession,claimId:string,targetId:string){
  if(!claimId||!targetId)throw new Error("Select a claim and a master directory record.");
  return apiRequest("rpc/admin_link_distributorship_claim",session,"POST",{p_claim_id:claimId,p_target_id:targetId});
}

export async function createAdminDirectoryOption(session:AuthSession,table:"subsidiary_companies"|"divisions"|"brands",payload:Record<string,unknown>){
  return apiRequest(table,session,"POST",payload,"return=representation");
}
export async function fetchProductEditorOptions(session:AuthSession,table:"companies"|"subsidiary_companies"|"divisions"|"brands"){
  const fields=table==="companies"?"id,name":table==="subsidiary_companies"?"id,name,parent_company_id":table==="divisions"?"id,name,company_id,subsidiary_company_id":"id,name,company_id,division_id";
  return apiRequest(table+"?select="+fields+"&order=name.asc&limit=5000",session);
}

export type AdminProductFilters={status?:string;missing?:string;companyId?:string};
export async function fetchAdminProductPage(session:AuthSession,query:string,filters:AdminProductFilters,offset:number,limit=50){
  const fields="id,name,normalized_name,company_id,subsidiary_company_id,division_id,brand_id,generic_name,strength_text,composition,strength_value,strength_unit,dosage_form,release_type,product_variant,product_description,is_published,verification_status";
  const params:string[]=["select="+fields,"order=name.asc","limit="+limit];
  const term=query.trim();
  if(term){const safe=term.replace(/[(),]/g," ");const encoded=encodeURIComponent("*"+safe+"*");params.push("or=(name.ilike."+encoded+",composition.ilike."+encoded+",generic_name.ilike."+encoded+",strength_text.ilike."+encoded+")");}
  if(filters.status)params.push("verification_status=eq."+encodeURIComponent(filters.status));
  if(filters.companyId)params.push("company_id=eq."+encodeURIComponent(filters.companyId));
  if(filters.missing==="composition")params.push("composition=is.null");
  if(filters.missing==="strength")params.push("strength_text=is.null");
  if(filters.missing==="dosage_form")params.push("dosage_form=is.null");
  if(filters.missing==="company")params.push("company_id=is.null");
  if(filters.missing==="generic_name")params.push("generic_name=is.null");
  let activeSession=session;
  if(session.expires_at<=Math.floor(Date.now()/1000)+60){const refreshed=await loadAuthSession();if(!refreshed)throw new Error("Your session has expired. Please sign in again.");activeSession=refreshed;}
  const response=await fetch(`${SUPABASE_URL}/rest/v1/products?${params.join("&")}`,{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`,Prefer:"count=exact",Range:`${offset}-${offset+limit-1}`}});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(data?.message||data?.details||"Could not search the product catalogue.");
  const range=response.headers.get("content-range")||"";const total=Number(range.split("/").pop());
  return {rows:Array.isArray(data)?data:[],total:Number.isFinite(total)?total:0};
}
export async function bulkUpdateAdminProducts(session:AuthSession,ids:string[],payload:Record<string,unknown>){
  if(!ids.length)throw new Error("Select at least one product.");
  if(ids.length>200)throw new Error("Bulk updates are limited to 200 selected products at a time.");
  return apiRequest("products?id=in.("+ids.map(encodeURIComponent).join(",")+")",session,"PATCH",payload,"return=representation");
}
export async function fetchAdminProducts(session:AuthSession,query:string){
  const fields="id,name,normalized_name,company_id,subsidiary_company_id,division_id,brand_id,generic_name,strength_text,composition,strength_value,strength_unit,dosage_form,release_type,product_variant,is_published,verification_status";
  const filter=query.trim()?"&name=ilike.*"+encodeURIComponent(query.trim())+"*":"";
  const order=query.trim()?"&order=name.asc":"&order=created_at.desc";
  return apiRequest("products?select="+fields+filter+order+"&limit=50",session);
}
const publicReadSession:AuthSession={access_token:SUPABASE_PUBLISHABLE_KEY,refresh_token:"",expires_at:Math.floor(Date.now()/1000)+86400,user:{id:"public"}};
export type IngredientOption={id:string;name:string;normalized_name:string;chemical_form?:string|null;verification_status:string};
export type ProductIngredientRow={id?:string;ingredient_id:string;ingredient_name?:string;ingredient_status?:string;strength_value:number|null;strength_unit:string|null;salt_form?:string;strength_basis?:string;sort_order:number;verification_status:string;source_note:string};
export async function fetchIngredientMaster(session:AuthSession){
  return apiRequest("active_ingredients?select=id,name,normalized_name,chemical_form,verification_status&order=name.asc&limit=2000",session) as Promise<IngredientOption[]>;
}
export type IngredientStrengthOption={id:string;ingredient_id:string;strength_text:string;normalized_strength:string;verification_status:string};
export async function fetchIngredientStrengths(session:AuthSession){
  return apiRequest("ingredient_strengths?select=id,ingredient_id,strength_text,normalized_strength,verification_status&order=strength_text.asc&limit=20000",session) as Promise<IngredientStrengthOption[]>;
}
export async function createAdminIngredients(session:AuthSession,rows:Array<{name:string;normalized_name:string}>){
  if(!rows.length)return [];
  return apiRequest("active_ingredients?on_conflict=normalized_name",session,"POST",rows.map(row=>({...row,verification_status:"pending_review"})),"resolution=ignore-duplicates,return=representation");
}
export async function createAdminIngredientStrengths(session:AuthSession,rows:Array<{ingredient_id:string;strength_text:string;normalized_strength:string}>){
  if(!rows.length)return [];
  return apiRequest("ingredient_strengths?on_conflict=ingredient_id,normalized_strength",session,"POST",rows.map(row=>({...row,verification_status:"pending_review",source_note:"Imported from ingredient master CSV"})),"resolution=ignore-duplicates,return=representation");
}
export async function createAdminIngredient(session:AuthSession,name:string){
  const normalized=name.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
  const rows=await apiRequest("active_ingredients",session,"POST",{name:name.trim(),normalized_name:normalized,verification_status:"pending_review"},"return=representation");
  return Array.isArray(rows)?rows[0]:rows;
}
export async function updateAdminIngredient(session:AuthSession,id:string,payload:Record<string,unknown>){
  return apiRequest("active_ingredients?id=eq."+encodeURIComponent(id),session,"PATCH",payload);
}
export async function fetchProductIngredients(session:AuthSession,productId:string){
  return apiRequest("product_ingredients?select=id,ingredient_id,strength_value,strength_unit,salt_form,strength_basis,sort_order,verification_status,source_note,active_ingredients(name,verification_status)&product_id=eq."+encodeURIComponent(productId)+"&order=sort_order.asc",session);
}
export async function saveAdminProductIngredients(session:AuthSession,productId:string,ingredients:ProductIngredientRow[]){
  return apiRequest("rpc/admin_save_product_ingredients",session,"POST",{p_product_id:productId,p_ingredients:ingredients.map((item,index)=>({ingredient_id:item.ingredient_id,strength_value:item.strength_value,strength_unit:item.strength_unit,salt_form:item.salt_form,strength_basis:item.strength_basis,sort_order:index+1,verification_status:item.verification_status,source_note:item.source_note}))});
}
export type CompositionCsvRow={product_id:string;product_name:string;company_name:string;ingredient_name:string;strength_value:string;strength_unit:string;salt_form:string;strength_basis:string;dosage_form:string;release_type:string;product_variant:string;source_note:string;component_order:number;row_number:number};
export async function previewCompositionImport(session:AuthSession,rows:CompositionCsvRow[]){return apiRequest("rpc/admin_preview_composition_import",session,"POST",{p_rows:rows});}
export async function importProductCompositions(session:AuthSession,rows:CompositionCsvRow[]){return apiRequest("rpc/admin_import_product_compositions",session,"POST",{p_rows:rows});}
export async function searchPublicProducts(query:string){
  // Use the same live directory search data as public search cards so product
  // detail pages receive company/division/brand, strength and composition fields.
  return apiRequest("rpc/search_public_medicines",publicReadSession,"POST",{p_query:query.trim(),p_limit:50});
}
export async function fetchPublicProductSubstitutes(productId:string){
  return apiRequest("rpc/find_product_substitutes",publicReadSession,"POST",{p_product_id:productId,p_limit:20});
}
export async function fetchProductSubstitutes(session:AuthSession,productId:string){
  return apiRequest("rpc/find_product_substitutes",session,"POST",{p_product_id:productId,p_limit:20});
}
export async function fetchProductEditorDetails(session:AuthSession,productId:string){
  const id=encodeURIComponent(productId);
  const [identity,packs,aliases]=await Promise.all([
    apiRequest("product_identity_attributes?select=identity_notes,verification_status&product_id=eq."+id,session),
    apiRequest("product_pack_variants?select=id,pack_description,normalized_pack,pack_quantity,pack_unit,verification_status&product_id=eq."+id+"&order=created_at.asc",session),
    apiRequest("product_aliases?select=id,alias_name,verification_status&product_id=eq."+id+"&order=created_at.asc",session)
  ]);
  return {identity:identity?.[0]||null,packs:packs||[],aliases:aliases||[]};
}
export async function saveAdminProduct(session:AuthSession,id:string|null,payload:Record<string,unknown>){
  if(id){await apiRequest("products?id=eq."+encodeURIComponent(id),session,"PATCH",payload);return {id};}
  const rows=await apiRequest("products",session,"POST",payload);
  return Array.isArray(rows)?rows[0]:rows;
}
export async function deleteAdminProduct(session:AuthSession,id:string){
  if(!id)throw new Error("Select a product before deleting.");
  const deleted=await apiRequest("products?id=eq."+encodeURIComponent(id),session,"DELETE",undefined,"return=representation");
  if(!Array.isArray(deleted)||deleted.length===0)throw new Error("No product was deleted. Check that you are signed in with Admin access and that this product still exists.");
  return deleted[0];
}
export async function saveProductIdentityNotes(session:AuthSession,productId:string,notes:string,productStatus:string){
  const status=productStatus==="pending"?"pending_review":productStatus;
  return apiRequest("product_identity_attributes?on_conflict=product_id",session,"POST",{product_id:productId,identity_notes:notes.trim()||null,verification_status:status},"resolution=merge-duplicates,return=representation");
}
export async function saveAdminPackVariant(session:AuthSession,id:string|null,payload:Record<string,unknown>){
  if(id){await apiRequest("product_pack_variants?id=eq."+encodeURIComponent(id),session,"PATCH",{...payload,updated_at:new Date().toISOString()});return {id};}
  return apiRequest("product_pack_variants",session,"POST",payload);
}
export async function addAdminProductAlias(session:AuthSession,productId:string,companyId:string|null,alias:string){
  return apiRequest("product_aliases",session,"POST",{product_id:productId,company_id:companyId,alias_name:alias,normalized_alias:alias.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," "),source:"admin_review",verification_status:"pending_review",created_by:session.user.id});
}


export type CatalogueImportRow = {
  row_number:number;
  product_name:string;
  company_name:string;
  division_name:string;
  brand_name:string;
  generic_name:string;
  composition:string;
  release_type:string;
  product_variant:string;
  strength:string;
  dosage_form:string;
  pack_size:string;
  duplicate_source:boolean;
  matched_product_id?:string|null;
  matched_company_id?:string|null;
};
export async function createCatalogueImportBatch(session:AuthSession,fileName:string,fileHash:string,totalRows:number){
  return apiRequest("rpc/admin_create_catalogue_import_batch",session,"POST",{p_file_name:fileName,p_file_sha256:fileHash,p_total_rows:totalRows});
}
export async function stageCatalogueImportRows(session:AuthSession,batchId:string,rows:CatalogueImportRow[]){
  return apiRequest("rpc/admin_stage_catalogue_import_rows",session,"POST",{p_batch_id:batchId,p_rows:rows});
}
export async function finishCatalogueImportStaging(session:AuthSession,batchId:string){
  return apiRequest("rpc/admin_finish_catalogue_import_staging",session,"POST",{p_batch_id:batchId});
}
export async function processCatalogueImportChunk(session:AuthSession,batchId:string,limit=1000){
  return apiRequest("rpc/admin_process_catalogue_import_chunk",session,"POST",{p_batch_id:batchId,p_limit:limit});
}
export async function fetchCatalogueImportBatches(session:AuthSession){
  return apiRequest("admin_catalogue_import_batches?select=id,file_name,total_rows,staged_rows,imported_rows,skipped_rows,status,created_at,completed_at&order=created_at.desc&limit=10",session);
}
export async function fetchCatalogueImportRowCounts(session:AuthSession,batchId:string){
  const statuses=["staged","imported","duplicate_source","duplicate_existing","invalid"];
  const counts:Record<string,number>={};
  for(const status of statuses){
    const response=await fetch(`${SUPABASE_URL}/rest/v1/admin_catalogue_import_rows?select=id&batch_id=eq.${encodeURIComponent(batchId)}&row_status=eq.${status}&limit=1`,{
      headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${session.access_token}`,Prefer:"count=exact",Range:"0-0"}
    });
    if(!response.ok)throw new Error("Could not read catalogue batch progress.");
    const range=response.headers.get("content-range")||"";
    const total=Number(range.split("/").pop());
    counts[status]=Number.isFinite(total)?total:0;
  }
  return counts;
}

export type CatalogueProductMatchCandidate = {
  product_id:string; product_name:string; company_id:string|null; company_name:string;
  strength_text:string|null; dosage_form:string|null; composition:string|null; release_type:string|null;
  product_score:number; company_score:number; confidence:number; reason:string;
};
export async function findCatalogueProductMatches(session:AuthSession,rows:{row_number:number;product_name:string;company_name:string;strength:string;dosage_form:string;generic_name:string;composition:string;release_type:string;product_variant:string;pack_size:string}[]){
  return apiRequest("rpc/admin_find_catalogue_product_matches",session,"POST",{p_rows:rows});
}


export const ADMIN_DIRECTORY_BACKUP_TABLES = [
  "companies","subsidiary_companies","company_entity_relationships","company_name_aliases","universal_import_company_research_runs","divisions","brands","products","product_aliases",
  "product_identity_attributes","product_pack_configurations","product_pack_variants",
  "active_ingredients","ingredient_strengths","ingredient_synonyms","product_ingredients",
  "distributor_accounts","distributor_public_profiles","distributor_memberships","distributor_applications",
  "distributorship_claims","product_match_reviews","import_batches","import_staged_rows","audit_events",
  "admin_catalogue_import_batches","admin_catalogue_import_rows","user_roles",
  "location_states","location_districts","location_cities","location_pincodes"
] as const;

const ADMIN_DIRECTORY_BACKUP_PRIMARY_KEYS:Record<string,string>={
  active_ingredients:"id",admin_catalogue_import_batches:"id",admin_catalogue_import_rows:"id",audit_events:"id",
  brands:"id",companies:"id",company_entity_relationships:"id",company_name_aliases:"id",universal_import_company_research_runs:"id",distributor_accounts:"id",distributor_applications:"id",distributor_memberships:"id",
  distributor_public_profiles:"account_id",distributorship_claims:"id",divisions:"id",import_batches:"id",
  import_staged_rows:"id",ingredient_strengths:"id",ingredient_synonyms:"id",location_cities:"id",
  location_districts:"id",location_pincodes:"pincode",location_states:"id",product_aliases:"id",
  product_identity_attributes:"product_id",product_ingredients:"id",product_match_reviews:"id",
  product_pack_configurations:"id",product_pack_variants:"id",products:"id",subsidiary_companies:"id",user_roles:"user_id"
};
export async function fetchAdminDirectoryBackupData(session:AuthSession,onProgress?:(table:string,rows:number)=>void){
  const backup:Record<string,any[]>={};
  let activeSession=session;
  if(session.expires_at<=Math.floor(Date.now()/1000)+60){
    const refreshed=await loadAuthSession();
    if(!refreshed)throw new Error("Your session has expired. Please sign in again.");
    activeSession=refreshed;
  }
  for(const table of ADMIN_DIRECTORY_BACKUP_TABLES){
    const primaryKey=ADMIN_DIRECTORY_BACKUP_PRIMARY_KEYS[table];
    if(!primaryKey)throw new Error("Backup stopped: no stable primary-key ordering is configured for "+table+".");
    onProgress?.(table,0);
    const countResponse=await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=${encodeURIComponent(primaryKey)}&limit=1`,{
      headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`,Prefer:"count=exact",Range:"0-0"}
    });
    const countData=await countResponse.json().catch(()=>null);
    if(!countResponse.ok){if(["company_entity_relationships","company_name_aliases","universal_import_company_research_runs"].includes(table)&&(countData?.code==="PGRST205"||countData?.code==="42P01")){backup[table]=[];continue;}throw new Error("Backup stopped at "+table+" while checking its record count: "+(countData?.message||countData?.details||"database request failed"));}
    const contentRange=countResponse.headers.get("content-range")||"";
    const expectedText=contentRange.split("/").pop()||"";
    const expected=expectedText==="*" ? NaN : Number(expectedText);
    if(!Number.isFinite(expected))throw new Error("Backup stopped: the database did not provide an exact record count for "+table+".");
    const all:any[]=[];let offset=0;const pageSize=1000;
    while(offset<expected){
      const page=await apiRequest(table+"?select=*&order="+encodeURIComponent(primaryKey)+".asc&limit="+pageSize+"&offset="+offset,activeSession);
      if(!Array.isArray(page))throw new Error("Backup stopped: "+table+" did not return a valid record list.");
      if(page.length===0)break;
      all.push(...page);offset+=page.length;onProgress?.(table,all.length);
      if(page.length<pageSize)break;
    }
    if(all.length!==expected)throw new Error("Backup incomplete for "+table+": expected "+expected.toLocaleString("en-IN")+" records but received "+all.length.toLocaleString("en-IN")+". No backup file was created.");
    backup[table]=all;
  }
  return backup;
}


export type DirectoryEntityTable="companies"|"subsidiary_companies"|"divisions"|"brands";
export async function fetchAdminCompanyEntityRelationships(session:AuthSession){
 return apiRequest("company_entity_relationships?select=id,parent_company_id,child_company_id,relationship_type,source_url,verification_status,is_published,effective_from,effective_to,created_at&order=created_at.desc&limit=1000",session);
}
export async function updateAdminCompanyEntityRelationship(session:AuthSession,id:string,status:"unverified"|"pending"|"verified"|"rejected"){
 return apiRequest("company_entity_relationships?id=eq."+encodeURIComponent(id),session,"PATCH",{verification_status:status,is_published:status==="verified"});
}
export function normalizeCompanyLegalName(value:string){
 let words=String(value||"").normalize("NFKC").toLowerCase().replace(/&/g," and ").replace(/[^a-z0-9]+/g," ").replace(/\s+/g," ").trim().split(" ").filter(Boolean);
 const suffixes=["private limited","pvt ltd","pvt limited","private ltd","limited","ltd","llp","llc","inc","incorporated","corporation","corp","company","co"].map(x=>x.split(" "));
 while(words.length){const suffix=suffixes.sort((a,b)=>b.length-a.length).find(x=>words.length>x.length&&x.every((w,i)=>words[words.length-x.length+i]===w));if(!suffix)break;words=words.slice(0,-suffix.length);}
 return words.join(" ");
}
export async function fetchAdminCompanyNameAliases(session:AuthSession,companyId:string){
 if(!companyId)return [];
 return apiRequest("company_name_aliases?select=id,company_id,alias_name,normalized_name,alias_type,source_url,verification_status,verified_by,verified_at,created_at&company_id=eq."+encodeURIComponent(companyId)+"&order=created_at.desc&limit=200",session);
}
export async function createAdminCompanyNameAlias(session:AuthSession,payload:{company_id:string;alias_name:string;alias_type:"former_legal_name"|"trading_name"|"known_alias";source_url:string}){
 const aliasName=payload.alias_name.trim(),normalized=normalizeCompanyLegalName(aliasName);
 if(normalized.length<2)throw new Error("Enter a valid company alias.");
 if(!/^https?:\/\//i.test(payload.source_url.trim()))throw new Error("Add the evidence URL for this alias.");
 return apiRequest("company_name_aliases",session,"POST",{...payload,alias_name:aliasName,normalized_name:normalized,verification_status:"unverified"});
}
export async function updateAdminCompanyNameAliasVerification(session:AuthSession,id:string,status:"verified"|"rejected"|"unverified"){
 return apiRequest("rpc/admin_set_company_name_alias_verification",session,"POST",{p_alias_id:id,p_status:status});
}
export async function fetchAdminDirectoryEntities(session:AuthSession,table:DirectoryEntityTable,query=""){
  const params=["select=*","limit=1000","order=name.asc"];
  if(query.trim()){
    const term=encodeURIComponent(query.trim().replace(/[(),]/g," "));
    if(table==="companies")params.push("or=(name.ilike.*"+term+"*,official_website_url.ilike.*"+term+"*,headquarters_city.ilike.*"+term+"*,headquarters_country.ilike.*"+term+"*)");
    else params.push("name=ilike.*"+term+"*");
  }
  return apiRequest(table+"?"+params.join("&"),session);
}
export async function saveAdminDirectoryEntity(session:AuthSession,table:DirectoryEntityTable,id:string|null,payload:Record<string,unknown>){
  if(id)return apiRequest(table+"?id=eq."+encodeURIComponent(id),session,"PATCH",payload);
  return apiRequest(table,session,"POST",payload);
}

export async function saveAdminLocationFromPin(session:AuthSession,pincode:string,districtName:string,stateName:string,cityName:string){
  if(!/^\d{6}$/.test(pincode))throw new Error("Enter a valid six-digit PIN code.");
  const stateRows=await apiRequest("location_states?select=id&name=eq."+encodeURIComponent(String(stateName)),session);
  let stateId=stateRows?.[0]?.id;
  if(!stateId){
    const created=await apiRequest("location_states",session,"POST",{name:stateName,is_active:true});
    stateId=Array.isArray(created)?created[0]?.id:created?.id;
  }
  if(!stateId)throw new Error("Could not create or find the state record.");
  const districtRows=await apiRequest("location_districts?select=id&state_id=eq."+encodeURIComponent(String(stateId))+"&name=eq."+encodeURIComponent(String(districtName)),session);
  let districtId=districtRows?.[0]?.id;
  if(!districtId){
    const created=await apiRequest("location_districts",session,"POST",{state_id:stateId,name:districtName});
    districtId=Array.isArray(created)?created[0]?.id:created?.id;
  }
  if(!districtId)throw new Error("Could not create or find the district record.");
  const normalizedCity=cityName.toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
  if(!normalizedCity)throw new Error("Enter a city or town name.");
  const cityRows=await apiRequest("location_cities?select=id&district_id=eq."+encodeURIComponent(String(districtId))+"&normalized_name=eq."+encodeURIComponent(normalizedCity),session);
  let cityId=cityRows?.[0]?.id;
  if(cityId){
    await apiRequest("location_cities?id=eq."+encodeURIComponent(cityId),session,"PATCH",{name:cityName.trim(),is_verified:true});
  }else{
    const created=await apiRequest("location_cities",session,"POST",{district_id:districtId,name:cityName.trim(),normalized_name:normalizedCity,is_verified:true});
    cityId=Array.isArray(created)?created[0]?.id:created?.id;
  }
  if(!cityId)throw new Error("Could not create or verify the city record.");
  await apiRequest("location_pincodes?on_conflict=pincode",session,"POST",{pincode,district_id:districtId,state_id:stateId,source:"postal_csv_directory",last_checked_at:new Date().toISOString()},"resolution=merge-duplicates,return=representation");
  return {stateId,districtId,cityId};
}

export async function verifyAndSaveAdminPincode(session:AuthSession,pincode:string){
  const resolved=await resolvePostalPincode(pincode);
  const stateName=resolved.stateName,districtName=resolved.districtName;
  const stateRows=await apiRequest("location_states?select=id&name=eq."+encodeURIComponent(stateName),session);
  let stateId=stateRows?.[0]?.id;
  if(!stateId){
    const created=await apiRequest("location_states",session,"POST",{name:stateName,is_active:true},"return=representation");
    stateId=Array.isArray(created)?created[0]?.id:created?.id;
  }
  if(!stateId)throw new Error("Could not save the verified state.");
  const districtRows=await apiRequest("location_districts?select=id&state_id=eq."+encodeURIComponent(String(stateId))+"&name=eq."+encodeURIComponent(districtName),session);
  let districtId=districtRows?.[0]?.id;
  if(!districtId){
    const created=await apiRequest("location_districts",session,"POST",{state_id:stateId,name:districtName},"return=representation");
    districtId=Array.isArray(created)?created[0]?.id:created?.id;
  }
  if(!districtId)throw new Error("Could not save the verified district.");
  await apiRequest("location_pincodes?on_conflict=pincode",session,"POST",{
    pincode:resolved.pincode,district_id:districtId,state_id:stateId,source:"postal_csv_directory",last_checked_at:new Date().toISOString()
  },"resolution=merge-duplicates,return=representation");
  return {pincode:resolved.pincode,districtName,stateName};
}

export async function fetchAdminServiceAreas(session:AuthSession){
  const [areas,pins]=await Promise.all([
    apiRequest("distributor_service_areas?select=id,account_id,pincode,district_name,state_name,coverage_scope,verification_status,review_note,reviewed_at,reviewed_by,created_at,distributor_accounts(legal_business_name,account_status)&order=created_at.desc&limit=10000",session),
    apiRequest("location_pincodes?select=pincode,source,last_checked_at&limit=10000",session)
  ]);
  const verified=new Set((Array.isArray(pins)?pins:[]).filter((pin:any)=>pin.source==="postal_csv_directory").map((pin:any)=>String(pin.pincode).trim()));
  return (Array.isArray(areas)?areas:[]).map((area:any)=>({...area,pin_verified:verified.has(String(area.pincode).trim())}));
}
export async function updateAdminServiceArea(session:AuthSession,id:string,status:string,note:string){
  if(!["pending","self_declared","approved","rejected","correction_requested"].includes(status))throw new Error("Invalid delivery-area status.");
  return apiRequest("rpc/admin_review_distributor_service_area",session,"POST",{p_service_area_id:id,p_decision:status,p_note:note.trim()||null});
}

export async function addAdminDistributorServiceArea(session:AuthSession,accountId:string,pincode:string){
  if(!accountId)throw new Error("Select a distributor first.");
  if(!/^\d{6}$/.test(pincode))throw new Error("Enter a valid six-digit PIN code.");
  return apiRequest("rpc/admin_add_distributor_service_area",session,"POST",{p_account_id:accountId,p_pincode:pincode});
}
export async function addAdminDistributorServiceDistrict(session:AuthSession,accountId:string,districtName:string,stateName:string){
 if(!accountId)throw new Error("Select a distributor first.");
 const rows=await apiRequest("distributor_service_areas",session,"POST",{account_id:accountId,pincode:null,district_name:districtName,state_name:stateName,verification_status:"approved",coverage_scope:"district",reviewed_at:new Date().toISOString(),reviewed_by:session.user.id});
 return Array.isArray(rows)?rows[0]||null:rows;
}
export async function fetchAdminCoverageData(session:AuthSession){
  return apiRequest("distributorship_claims?select=*,distributor_accounts(legal_business_name,account_status),companies(name),divisions(name),brands(name),products(name),location_cities(name)&order=submitted_at.desc&limit=5000",session);
}
export async function createAdminCoverageRecord(session:AuthSession,payload:Record<string,unknown>){
  return apiRequest("distributorship_claims",session,"POST",{...payload,submitted_by:session.user.id,status:payload.status||"pending"},"return=representation");
}
export async function updateAdminCoverageRecord(session:AuthSession,id:string,payload:Record<string,unknown>){
  return apiRequest("distributorship_claims?id=eq."+encodeURIComponent(id),session,"PATCH",payload,"return=representation");
}


export type PublicDirectoryKind="product"|"company"|"division"|"brand"|"distributor"|"composition"|"city";
export async function fetchPublicDirectoryRecord(kind:PublicDirectoryKind,slug:string){
  const decodedSlug=decodeURIComponent(slug);
  const productIdMatch=kind==="product"?decodedSlug.match(/--([0-9a-f]{8}-[0-9a-f-]{27,})$/i):null;
  const directoryIdMatch=(kind==="company"||kind==="division"||kind==="brand")?decodedSlug.match(/--([0-9a-f]{8}-[0-9a-f-]{27,})$/i):null;
  const distributorIdMatch=kind==="distributor"?decodedSlug.match(/--([0-9a-f]{8}-[0-9a-f-]{27,})$/i):null;
  const nameSlug=productIdMatch||directoryIdMatch||distributorIdMatch?decodedSlug.slice(0,(productIdMatch||directoryIdMatch||distributorIdMatch)!.index):decodedSlug;
  const query=nameSlug.replace(/-(\d+)-(\d+)-/g,"-$1.$2-").replace(/-/g," ").trim();
  const pattern="*"+encodeURIComponent(query)+"*";
  let rows:any[]=[];
  if(kind==="product"){
    if(productIdMatch?.[1]){
      const direct=await apiRequest("products?select=*,companies(name),divisions(name),brands(name)&id=eq."+encodeURIComponent(productIdMatch[1])+"&is_published=eq.true&limit=1",publicReadSession).catch(()=>[]);
      const row=Array.isArray(direct)?direct[0]:null;
      if(row){
        const record={...row,company_name:row.companies?.name||"",division_name:row.divisions?.name||"",brand_name:row.brands?.name||""};
        delete record.companies;delete record.divisions;delete record.brands;
        return record;
      }
      return null;
    }
    const norm=(v:string)=>String(v||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").replace(/^\d+-/,"");
    const targetSlug=norm(nameSlug);
    const cleanQuery=query.replace(/^\d+\s+/,"").trim();
    const variants=[...new Set([query,cleanQuery].filter(Boolean))];
    let matched:any=null;
    for(const term of variants){
      const found=await searchPublicProducts(term).catch(()=>[]);
      rows=Array.isArray(found)?found:[];
      matched=rows.find((row:any)=>norm(row.name)===targetSlug)||null;
      if(matched)break;
    }
    if(!matched){
      const firstToken=cleanQuery.split(/\s+/).filter(Boolean)[0]||"";
      if(firstToken.length>=3){
        const fallback=await searchPublicProducts(firstToken).catch(()=>[]);
        if(Array.isArray(fallback))matched=fallback.find((row:any)=>norm(row.name)===targetSlug)||null;
      }
    }
    if(matched?.id){const details=await apiRequest("products?select=product_description&id=eq."+encodeURIComponent(String(matched.id))+"&limit=1",publicReadSession).catch(()=>[]);return {...matched,...(details?.[0]||{})};}
    return null;
  }
  if(kind==="company"||kind==="division"||kind==="brand"){
    const table=kind==="company"?"companies":kind==="division"?"divisions":"brands";
    rows=directoryIdMatch?.[1]
      ? await apiRequest(table+"?select=*&id=eq."+encodeURIComponent(directoryIdMatch[1])+"&is_published=eq.true&limit=1",publicReadSession).catch(()=>[])
      : await apiRequest(table+"?select=*&name=ilike."+pattern+"&is_published=eq.true&limit=20",publicReadSession);
  }else if(kind==="distributor"){
    if(distributorIdMatch?.[1]){
      const profile=await apiRequest("rpc/get_public_distributor_profile",publicReadSession,"POST",{p_account_id:distributorIdMatch[1]}).catch(()=>null);
      return profile&&typeof profile==="object"&&!Array.isArray(profile)?profile:null;
    }
    const normName=(value:string)=>String(value||"").toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]+/g,"").trim();
    const normDistributor=normName;
    const accountRows=await apiRequest("rpc/search_public_distributors",publicReadSession,"POST",{p_query:distributorIdMatch?.[1]?"":query,p_limit:200}).catch(()=>[]);
    const matchedAccount=Array.isArray(accountRows)?accountRows.find((row:any)=>distributorIdMatch?.[1]?String(row.account_id)===String(distributorIdMatch[1]):normDistributor(row.display_name||row.legal_business_name)===normDistributor(query)):null;
    const accountId=distributorIdMatch?.[1]||matchedAccount?.account_id||"";
    const directoryFilter=accountId?"&distributor_account_id=eq."+encodeURIComponent(accountId):"&distributor_name=ilike."+pattern;
    const directoryRows=await apiRequest("distributorship_directory?select=id,distributor_name,company_id,company_name,division_name,category,location_city,location_district,territory,verification_status,distributor_account_id&status=eq.active&verification_status=eq.verified"+directoryFilter+"&order=company_name.asc&limit=1000",publicReadSession).catch(()=>[]);
    const grouped=new Map<string,any>();
    if(matchedAccount){const name=matchedAccount.display_name||matchedAccount.legal_business_name||"";grouped.set(String(matchedAccount.account_id),{...matchedAccount,name,legal_business_name:name,record_type:"distributor",companies:[]});}
    (Array.isArray(directoryRows)?directoryRows:[]).forEach((row:any)=>{
      const name=row.distributor_name||"";const key=String(row.distributor_account_id||normName(name));if(!key)return;
      const entry=grouped.get(key)||{name,legal_business_name:name,record_type:"distributor",account_id:row.distributor_account_id||null,business_city_name:row.location_city,business_district_name:row.location_district,companies:[]};
      const companyKey=normName(row.company_name);
      let company=entry.companies.find((item:any)=>normName(item.company_name)===companyKey);
      if(!company){company={id:row.company_id||null,company_id:row.company_id||null,company_name:row.company_name,division_names:[],territories:[],categories:[],location_city:row.location_city,location_district:row.location_district,verification_status:row.verification_status};entry.companies.push(company);}
      if(row.division_name&&!company.division_names.includes(row.division_name))company.division_names.push(row.division_name);
      if(row.territory&&!company.territories.includes(row.territory))company.territories.push(row.territory);
      if(row.category&&!company.categories.includes(row.category))company.categories.push(row.category);
      if(!entry.account_id&&row.distributor_account_id)entry.account_id=row.distributor_account_id;
      if(!entry.business_city_name&&row.location_city)entry.business_city_name=row.location_city;
      if(!entry.business_district_name&&row.location_district)entry.business_district_name=row.location_district;
      entry.verification_status="verified";
      grouped.set(key,entry);
    });
    rows=[...grouped.values()].map((row:any)=>({...row,companies:row.companies.sort((a:any,b:any)=>String(a.company_name||"").localeCompare(String(b.company_name||"")))}));
  }else if(kind==="composition"){
    // Composition pages are strength-specific product searches, not ingredient-master records.
    return {name:query};
  }else{
    rows=await apiRequest("location_cities?select=*&name=ilike."+pattern+"&is_verified=eq.true&limit=20",publicReadSession);
  }
  if((!Array.isArray(rows)||rows.length===0)&&(kind==="company"||kind==="division"||kind==="brand")){
    // Stable-ID routes must resolve only to that exact record. A stale or
    // invalid ID must not silently open a different similarly named entity.
    if(directoryIdMatch?.[1])return null;
    const label=kind==="company"?"Company":kind==="division"?"Division":"Brand";
    rows=await searchPublicDirectory(label,query).catch(()=>[]);
  }
  const norm=(v:string)=>String(v||"").toLowerCase().replace(/\b(limited|ltd\.?)\b/g,"ltd").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  // Legal suffixes are frequently abbreviated in imported company masters
  // (e.g. "Industries Ltd" vs "Industries Limited"). Retry company lookup
  // using the distinctive name tokens before declaring the profile missing.
  if(kind==="company"&&(!Array.isArray(rows)||!rows.some((row:any)=>norm(row.name)===norm(query)))){
    const tokens=query.split(/\s+/).filter((word:string)=>word.length>2&&!/^(limited|ltd|private|pvt|company|co|inc)$/i.test(word));
    if(tokens.length>=2){
      const broadPattern="*"+tokens.map((word:string)=>encodeURIComponent(word)).join("*")+"*";
      const broader=await apiRequest("companies?select=*&name=ilike."+broadPattern+"&limit=100",publicReadSession).catch(()=>[]);
      if(Array.isArray(broader)&&broader.length)rows=[...broader,...(Array.isArray(rows)?rows:[])];
    }
  }
  const matched=(Array.isArray(rows)?rows:[]).find((row:any)=>norm(row.name||row.legal_business_name||row.distributor_accounts?.legal_business_name)===norm(nameSlug))
    ||(Array.isArray(rows)?rows[0]:null)||null;
  if(matched&&(kind==="division"||kind==="brand")){
    const parentIds=[matched.company_id,matched.subsidiary_company_id].filter(Boolean).map(String);
    if(parentIds.length){
      const parents=await apiRequest("companies?select=id,name&id=in.("+parentIds.map(encodeURIComponent).join(",")+")",publicReadSession).catch(()=>[]);
      const names=new Map((Array.isArray(parents)?parents:[]).map((row:any)=>[String(row.id),row.name]));
      matched.company_name=names.get(String(matched.company_id))||matched.company_name||"";
      matched.subsidiary_company_name=names.get(String(matched.subsidiary_company_id))||"";
    }
  }
  return matched;
}

export async function fetchAdminDistributorshipDirectory(session:AuthSession,query="",offset=0){
  const params=["select=*","order=distributor_name.asc","limit=200","offset="+Math.max(0,offset)];
  if(query.trim()){
    const term=encodeURIComponent(query.trim().replace(/[(),]/g," "));
    params.push("or=(distributor_name.ilike.*"+term+"*,company_name.ilike.*"+term+"*,location_city.ilike.*"+term+"*,location_district.ilike.*"+term+"*)");
  }
  return apiRequest("distributorship_directory?"+params.join("&"),session);
}
export async function updateAdminDistributorshipDirectory(session:AuthSession,id:string,payload:Record<string,unknown>){
  return apiRequest("distributorship_directory?id=eq."+encodeURIComponent(id),session,"PATCH",payload);
}

export async function searchPublicDirectory(searchType:string,query:string,offset=0){
  const term=query.trim();
  const pattern="*"+encodeURIComponent(term)+"*";
  const kinds=searchType==="All"||searchType==="Everything"?["Product","Company","Division","Brand","Distributor"]:[searchType];
  const tasks=kinds.map(async(kind)=>{
    if(kind==="Product"){
      if(term){
        const rows=await apiRequest("rpc/search_public_medicines",publicReadSession,"POST",{p_query:term,p_limit:100,p_offset:Math.max(0,offset)});
        return (Array.isArray(rows)?rows:[]).map((row:any)=>({...row,record_type:"product"}));
      }
      const rows=await apiRequest("products?select=*,companies(name),divisions(name),brands(name)&is_published=eq.true&verification_status=neq.rejected&order=name.asc&limit=100&offset="+Math.max(0,offset),publicReadSession);
      return (Array.isArray(rows)?rows:[]).map((row:any)=>({...row,company_name:row.companies?.name||"",division_name:row.divisions?.name||"",brand_name:row.brands?.name||"",record_type:"product"}));
    }
    if(kind==="Company"||kind==="Division"||kind==="Brand"){
      const table=kind==="Company"?"companies":kind==="Division"?"divisions":"brands";
      const filter=term?"&name=ilike."+pattern:"";
      const rows=await apiRequest(table+"?select=*&is_published=eq.true&verification_status=neq.rejected"+filter+"&order=name.asc&limit=100&offset="+Math.max(0,offset),publicReadSession);
      const items=Array.isArray(rows)?rows:[];
      if(kind==="Company")return items.map((row:any)=>({...row,record_type:"company"}));
      const companyIds=[...new Set(items.flatMap((row:any)=>[row.company_id,row.subsidiary_company_id]).filter(Boolean).map(String))];
      const companyRows=companyIds.length?await apiRequest("companies?select=id,name&id=in.("+companyIds.map(encodeURIComponent).join(",")+")",publicReadSession).catch(()=>[]):[];
      const companyNames=new Map((Array.isArray(companyRows)?companyRows:[]).map((row:any)=>[String(row.id),row.name]));
      return items.map((row:any)=>({...row,company_name:companyNames.get(String(row.company_id))||row.company_name||"",subsidiary_company_name:companyNames.get(String(row.subsidiary_company_id))||"",record_type:kind.toLowerCase()}));
    }
    if(kind==="Distributor"){
      const [accountRows,directoryRows]=await Promise.all([
        apiRequest("rpc/search_public_distributors",publicReadSession,"POST",{p_query:term,p_limit:100}).catch(()=>[]),
        apiRequest("distributorship_directory?select=id,distributor_name,company_name,division_name,category,location_city,location_district,territory,verification_status,distributor_account_id&status=eq.active&verification_status=eq.verified"+(term?"&or=(distributor_name.ilike.*"+encodeURIComponent(term)+"*,company_name.ilike.*"+encodeURIComponent(term)+"*,location_city.ilike.*"+encodeURIComponent(term)+"*,location_district.ilike.*"+encodeURIComponent(term)+"*,territory.ilike.*"+encodeURIComponent(term)+"*)":"")+"&order=distributor_name.asc&limit=1000",publicReadSession).catch(()=>[])
      ]);
      const normName=(value:string)=>String(value||"").toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]+/g,"").trim();
      const grouped=new Map<string,any>();
      const distributorKey=(accountId:any,name:any)=>String(accountId||normName(name));
      (Array.isArray(accountRows)?accountRows:[]).forEach((row:any)=>{const name=row.display_name||row.legal_business_name||"";const key=distributorKey(row.account_id,name);if(key)grouped.set(key,{...row,name,legal_business_name:name,verification_status:row.account_status==="approved"?"account_approved":"unverified",record_type:"distributor",companies:[]});});
      (Array.isArray(directoryRows)?directoryRows:[]).forEach((row:any)=>{
        const name=row.distributor_name||"";const key=distributorKey(row.distributor_account_id,name);if(!key)return;
        const entry=grouped.get(key)||{name,legal_business_name:name,record_type:"distributor",account_id:row.distributor_account_id||null,business_city_name:row.location_city,business_district_name:row.location_district,verification_status:row.verification_status,companies:[]};
        const companyKey=normName(row.company_name);
        let company=entry.companies.find((item:any)=>normName(item.company_name)===companyKey);
        if(!company){company={id:row.id,company_name:row.company_name,division_names:[],territories:[],categories:[],location_city:row.location_city,location_district:row.location_district,verification_status:row.verification_status};entry.companies.push(company);}
        if(row.division_name&&!company.division_names.includes(row.division_name))company.division_names.push(row.division_name);
        if(row.territory&&!company.territories.includes(row.territory))company.territories.push(row.territory);
        if(row.category&&!company.categories.includes(row.category))company.categories.push(row.category);
        if(!entry.account_id&&row.distributor_account_id)entry.account_id=row.distributor_account_id;
        if(!entry.business_city_name&&row.location_city)entry.business_city_name=row.location_city;
        if(!entry.business_district_name&&row.location_district)entry.business_district_name=row.location_district;
        entry.verification_status="verified";
        grouped.set(key,entry);
      });
      return [...grouped.values()].map((row:any)=>({...row,companies:row.companies.sort((a:any,b:any)=>String(a.company_name||"").localeCompare(String(b.company_name||"")))}));
    }
    return [];
  });
  const settled=await Promise.allSettled(tasks);
  const combined=settled.flatMap((result)=>result.status==="fulfilled"?result.value:[]);
  const partialErrors=settled.flatMap((result,index)=>result.status==="rejected"?[kinds[index]]:[]);
  let sponsored=new Set<string>();
  try{sponsored=await fetchSponsoredAccountIds();}catch(error){partialErrors.push("Sponsored listing labels");}
  const ordered=combined.map((row:any)=>row.record_type==="distributor"&&sponsored.has(String(row.account_id))?{...row,is_sponsored:true}:row).sort((a:any,b:any)=>Number(Boolean(b.record_type==="distributor"&&b.is_sponsored))-Number(Boolean(a.record_type==="distributor"&&a.is_sponsored)));
  Object.defineProperty(ordered,"partialErrors",{value:partialErrors,enumerable:false});
  return ordered;
}
export async function fetchPublicCompanyDistributors(companyName:string,companyId?:string){
  const pattern=encodeURIComponent(companyName.trim());
  const select="select=id,distributor_name,company_name,company_id,division_name,category,location_city,location_district,territory,verification_status,distributor_account_id&status=eq.active&verification_status=eq.verified&order=distributor_name.asc&limit=1000";
  const norm=(v:string)=>String(v||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"").replace(/limited$/,"ltd").trim();
  let rows:any[]=[];
  if(companyId){
    rows=await apiRequest("distributorship_directory?"+select+"&company_id=eq."+encodeURIComponent(companyId),publicReadSession).catch(()=>[]);
    // Include exact-name legacy rows with a NULL company_id even when this
    // company already has canonical links. Never borrow rows assigned to
    // another company.
    const legacy=await apiRequest("distributorship_directory?"+select+"&company_name=ilike."+pattern,publicReadSession).catch(()=>[]);
    const unlinked=(Array.isArray(legacy)?legacy:[]).filter((row:any)=>!row.company_id&&norm(row.company_name)===norm(companyName));
    const existingIds=new Set((Array.isArray(rows)?rows:[]).map((row:any)=>String(row.id)));
    rows=[...(Array.isArray(rows)?rows:[]),...unlinked.filter((row:any)=>!existingIds.has(String(row.id)))];
  }else{
    rows=await apiRequest("distributorship_directory?"+select+"&company_name=ilike."+pattern,publicReadSession).catch(()=>[]);
  }
  if((!Array.isArray(rows)||rows.length===0)&&!companyId&&companyName.trim()){
    const firstToken=encodeURIComponent(companyName.trim().split(/\s+/)[0]);
    const candidates=await apiRequest("distributorship_directory?"+select+"&company_name=ilike.*"+firstToken+"*",publicReadSession).catch(()=>[]);
    const target=norm(companyName);
    rows=(Array.isArray(candidates)?candidates:[]).filter((row:any)=>norm(row.company_name)===target);
  }
  const grouped=new Map<string,any>();
  (Array.isArray(rows)?rows:[]).forEach((row:any)=>{
    const nameKey=norm(row.distributor_name);if(!nameKey)return;
    const key=String(row.distributor_account_id||nameKey);
    const entry=grouped.get(key)||{name:row.distributor_name,record_type:"distributor",account_id:row.distributor_account_id||null,locations:[],location_cities:[],location_districts:[],relationships:[]};
    const location=[row.location_city,row.location_district,row.territory].filter(Boolean).join(", ");
    if(location&&!entry.locations.includes(location))entry.locations.push(location);
    const city=String(row.location_city||"").trim(),district=String(row.location_district||"").trim();
    if(city&&!entry.location_cities.includes(city))entry.location_cities.push(city);
    if(district&&!entry.location_districts.includes(district))entry.location_districts.push(district);
    const relationship={division_name:row.division_name,category:row.category,territory:row.territory};
    if(!entry.relationships.some((x:any)=>JSON.stringify(x)===JSON.stringify(relationship)))entry.relationships.push(relationship);
    if(!entry.account_id&&row.distributor_account_id)entry.account_id=row.distributor_account_id;
    grouped.set(key,entry);
  });
  const groupedRows=[...grouped.values()];
  const accountIds=groupedRows.map((row:any)=>row.account_id).filter(Boolean);
  if(accountIds.length){
    const profiles=await apiRequest("distributor_public_profiles?select=account_id,public_listing_enabled,public_whatsapp,public_phone,public_email,public_address&account_id=in.("+accountIds.map((id:string)=>encodeURIComponent(id)).join(",")+")",publicReadSession).catch(()=>[]);
    const byAccount=new Map((Array.isArray(profiles)?profiles:[]).filter((row:any)=>row.public_listing_enabled===true).map((row:any)=>[String(row.account_id),row]));
    groupedRows.forEach((row:any)=>Object.assign(row,byAccount.get(String(row.account_id))||{}));
  }
  return groupedRows.sort((a:any,b:any)=>String(a.name).localeCompare(String(b.name)));
}
export async function fetchPublicEntityProducts(kind:"company"|"division"|"brand",entity:any,query=""){
  const id=String(entity?.id||"");
  const field=kind+"_id";
  const params=["select=*","is_published=eq.true","verification_status=neq.rejected","order=name.asc","limit=1000"];
  if(id)params.push(field+"=eq."+encodeURIComponent(id));
  else if(entity?.name)params.push(field.replace("_id","_name")+"=ilike."+encodeURIComponent(entity.name));
  if(query.trim())params.push("name=ilike.*"+encodeURIComponent(query.trim())+"*");
  if(id){
    const all:any[]=[];let offset=0;
    while(true){
      const page=await apiRequest("products?"+params.join("&")+"&offset="+offset,publicReadSession).catch(()=>[]);
      if(!Array.isArray(page)||page.length===0)break;
      all.push(...page);offset+=page.length;
      if(page.length<1000)break;
    }
    // Canonical-ID matches are authoritative. Also include legacy rows with
    // a NULL foreign key only when their corresponding entity name matches
    // exactly after normalization; never pull records linked elsewhere.
    const term=query.trim()||String(entity?.name||"");
    const found=await searchPublicDirectory("Product",term);
    const norm=(v:string)=>String(v||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g," ").trim();
    const legacy=(Array.isArray(found)?found:[])
      .filter((row:any)=>!row[field]&&norm(row[field.replace("_id","_name")]||"")===norm(entity?.name));
    const byId=new Map<string,any>();
    [...all,...legacy].forEach((row:any)=>{if(row?.id)byId.set(String(row.id),row);});
    return [...byId.values()].map((row:any)=>({...row,record_type:"product"}));
  }
  const term=query.trim()||String(entity?.name||"");
  const found=await searchPublicDirectory("Product",term);
  const norm=(v:string)=>String(v||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g," ").trim();
  return (Array.isArray(found)?found:[]).filter((row:any)=>norm(row[field.replace("_id","_name")]||row.company_name)===norm(entity?.name)).map((row:any)=>({...row,record_type:"product"}));
}
export async function fetchPublicDirectoryStats():Promise<Record<string,number>>{
  const result=await apiRequest("rpc/get_public_directory_stats",publicReadSession,"POST",{});
  return result&&typeof result==="object"?result as Record<string,number>:{companies:0,brands:0,divisions:0,products:0,distributors:0};
}


export type PublicDirectoryStats={companies:number;verifiedCompanies:number;products:number;verifiedProducts:number;distributors:number;relationships:number;cities:{name:string;district:string;distributors:number}[];companyNetworks:{name:string;relationships:number}[]};
async function fetchPublicCount(path:string){
 const response=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{method:"HEAD",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${publicReadSession.access_token}`,Prefer:"count=exact",Range:"0-0"}});
 if(!response.ok)throw new Error("Public directory counts are temporarily unavailable.");
 const range=response.headers.get("content-range")||"",total=Number(range.slice(range.lastIndexOf("/")+1));
 if(!Number.isFinite(total))throw new Error("The directory count was not returned.");
 return total;
}
export async function fetchPublicNetworkStats():Promise<PublicDirectoryStats>{
 const [companies,verifiedCompanies,products,verifiedProducts,firstRelationships,secondRelationships]=await Promise.all([
  fetchPublicCount("companies?select=id&is_published=eq.true&verification_status=neq.rejected"),
  fetchPublicCount("companies?select=id&is_published=eq.true&verification_status=eq.verified"),
  fetchPublicCount("products?select=id&is_published=eq.true&verification_status=neq.rejected"),
  fetchPublicCount("products?select=id&is_published=eq.true&verification_status=eq.verified"),
  apiRequest("distributorship_directory?select=distributor_name,company_name,location_city,location_district&status=eq.active&verification_status=eq.verified&limit=1000&offset=0",publicReadSession),
  apiRequest("distributorship_directory?select=distributor_name,company_name,location_city,location_district&status=eq.active&verification_status=eq.verified&limit=1000&offset=1000",publicReadSession)
 ]);
 const rows=[...(Array.isArray(firstRelationships)?firstRelationships:[]),...(Array.isArray(secondRelationships)?secondRelationships:[])];
 const distributorNames=new Set<string>(),companyPairs=new Set<string>(),cityGroups=new Map<string,{name:string;district:string;distributors:Set<string>}>(),companyGroups=new Map<string,{name:string;relationships:number}>();
 for(const row of rows){
  const distributor=String(row.distributor_name||"").trim(),distributorKey=distributor.toLocaleLowerCase();if(distributorKey)distributorNames.add(distributorKey);
  const city=String(row.location_city||"").trim(),district=String(row.location_district||"").trim();
  if(city){const key=city.toLocaleLowerCase(),group=cityGroups.get(key)||{name:city,district,distributors:new Set<string>()};if(distributorKey)group.distributors.add(distributorKey);cityGroups.set(key,group);}
  const company=String(row.company_name||"").trim();if(company){companyPairs.add(distributorKey+"|"+company.toLocaleLowerCase());const key=company.toLocaleLowerCase(),group=companyGroups.get(key)||{name:company,relationships:0};group.relationships+=1;companyGroups.set(key,group);} 
 }
 return {companies,verifiedCompanies,products,verifiedProducts,distributors:distributorNames.size,relationships:companyPairs.size,cities:[...cityGroups.values()].map(x=>({name:x.name,district:x.district,distributors:x.distributors.size})).sort((a,b)=>b.distributors-a.distributors),companyNetworks:[...companyGroups.values()].sort((a,b)=>b.relationships-a.relationships)};
}
export async function fetchPublicCityDistributors(cityName:string){
 const term=encodeURIComponent(cityName.trim());
 const path="distributorship_directory?select=distributor_name,distributor_account_id,company_name,division_name,location_city,location_district,territory&status=eq.active&verification_status=eq.verified&location_city=ilike."+term+"&order=distributor_name.asc";
 const [first,second]=await Promise.all([apiRequest(path+"&limit=1000&offset=0",publicReadSession),apiRequest(path+"&limit=1000&offset=1000",publicReadSession)]);
 const rows=[...(Array.isArray(first)?first:[]),...(Array.isArray(second)?second:[])];
 const grouped=new Map<string,any>();
 for(const row of Array.isArray(rows)?rows:[]){
  const name=String(row.distributor_name||"").trim(),key=String(row.distributor_account_id||name.toLocaleLowerCase());if(!key)continue;
  const item=grouped.get(key)||{name,account_id:row.distributor_account_id||null,city:row.location_city||cityName,district:row.location_district||"",companies:[],territories:[]};
  if(row.company_name&&!item.companies.includes(row.company_name))item.companies.push(row.company_name);
  if(row.territory&&!item.territories.includes(row.territory))item.territories.push(row.territory);
  grouped.set(key,item);
 }
 return [...grouped.values()].sort((a,b)=>a.name.localeCompare(b.name));
}

export async function fetchAdminDistributorCatalogue(session:AuthSession,accountId:string){
  if(!accountId)throw new Error("Select a distributor first.");
  const rows=await apiRequest("rpc/admin_list_distributor_catalogue",session,"POST",{p_account_id:accountId});
  return Array.isArray(rows)?rows:[];
}
export async function searchAdminCatalogueCompanies(session:AuthSession,query:string){
  const term=query.trim(); if(term.length<2) return [];
  const pattern=encodeURIComponent(term.replace(/[(),]/g," "));
  const [companies,subsidiaries]=await Promise.all([apiRequest("companies?select=id,name&name=ilike.*"+pattern+"*&order=name.asc&limit=20",session).catch(()=>[]),apiRequest("subsidiary_companies?select=id,name&name=ilike.*"+pattern+"*&order=name.asc&limit=20",session).catch(()=>[])]);
  const seen=new Set<string>(); return [...(Array.isArray(companies)?companies:[]).map((x:any)=>({...x,entity_type:"company"})),...(Array.isArray(subsidiaries)?subsidiaries:[]).map((x:any)=>({...x,entity_type:"subsidiary"}))].filter((x:any)=>{const key=String(x.id);if(seen.has(key))return false;seen.add(key);return true;}).slice(0,30);
}
export async function submitAdminDistributorCatalogueProposals(session:AuthSession,accountId:string,proposals:Array<Record<string,unknown>>){
  if(!accountId)throw new Error("Select a distributor first.");
  if(!proposals.length)throw new Error("No new company or product proposals to submit.");
  return apiRequest("rpc/admin_submit_distributor_catalogue_proposals",session,"POST",{p_account_id:accountId,p_proposals:proposals});
}
export async function matchAdminDistributorCatalogueRows(session:AuthSession,rows:Array<Record<string,unknown>>,searchAllCompanies=true,onProgress?:(completed:number,total:number)=>void){
  if(!rows.length)throw new Error("Select rows containing product names.");
  // Keep each database search request small: matching scans the 70k+ product master.
  // Sequential chunks avoid PostgREST statement timeouts and database connection spikes.
  const chunkSize=20;const matched:any[]=[];
  for(let start=0;start<rows.length;start+=chunkSize){
    const chunk=rows.slice(start,start+chunkSize);
    const result=await apiRequest("rpc/admin_match_distributor_catalogue_rows",session,"POST",{p_rows:chunk,p_limit_per_row:15,p_search_all_companies:searchAllCompanies});
    if(Array.isArray(result))matched.push(...result);
    onProgress?.(Math.min(start+chunk.length,rows.length),rows.length);
  }
  return matched;
}
export async function importAdminDistributorCatalogue(session:AuthSession,accountId:string,rows:Array<Record<string,unknown>>){
  if(!accountId)throw new Error("Select a distributor first.");
  if(!rows.length)throw new Error("Select confirmed product matches before importing.");
  return apiRequest("rpc/admin_import_distributor_catalogue_selected",session,"POST",{p_account_id:accountId,p_rows:rows});
}

export type UniversalImportProfile = "product_master"|"company_directory"|"distributor_catalogue"|"distributor_coverage"|"directory_corrections"|"distributor_records";
export async function createUniversalImportBatch(session:AuthSession,profile:UniversalImportProfile,fileName:string,fileHash:string,fileSize:number,totalRows:number){
 return apiRequest("rpc/admin_create_universal_import_batch",session,"POST",{p_profile:profile,p_file_name:fileName,p_file_sha256:fileHash,p_file_size_bytes:fileSize,p_total_rows:totalRows});
}
export async function saveUniversalImportMapping(session:AuthSession,batchId:string,mapping:Record<string,string>){
 return apiRequest("rpc/admin_save_universal_import_mapping",session,"POST",{p_batch_id:batchId,p_mapping:mapping});
}
export async function stageUniversalImportRows(session:AuthSession,batchId:string,rows:any[]){
 return apiRequest("rpc/admin_stage_universal_import_rows",session,"POST",{p_batch_id:batchId,p_rows:rows});
}
export async function finishUniversalImportReview(session:AuthSession,batchId:string){
 return apiRequest("rpc/admin_finish_universal_import_review",session,"POST",{p_batch_id:batchId});
}
export async function fetchUniversalImportBatches(session:AuthSession){
 return apiRequest("universal_import_batches?select=id,import_profile,file_name,total_rows,staged_rows,valid_rows,invalid_rows,matched_rows,review_rows,imported_rows,skipped_rows,status,legacy_batch_id,field_mapping,created_at,completed_at&order=created_at.desc&limit=50",session);
}
export async function fetchUniversalImportRows(session:AuthSession,batchId:string,offset=0,limit=500){
 return apiRequest("universal_import_rows?select=id,batch_id,row_number,raw_record,mapped_record,validation_errors,match_candidates,matched_entity_type,matched_entity_id,row_status,review_note&batch_id=eq."+encodeURIComponent(batchId)+"&order=row_number.asc&limit="+Math.min(1000,Math.max(1,limit))+"&offset="+Math.max(0,offset),session);
}
export async function setUniversalImportRowDecision(session:AuthSession,rowId:string,decision:string,note:string|null,entityType:string|null=null,entityId:string|null=null){
 return apiRequest("rpc/admin_set_universal_import_row_decision",session,"POST",{p_row_id:rowId,p_decision:decision,p_note:note,p_matched_entity_type:entityType,p_matched_entity_id:entityId});
}
export async function setUniversalImportLegacyBatch(session:AuthSession,batchId:string,legacyBatchId:string){
 return apiRequest("rpc/admin_set_universal_import_legacy_batch",session,"POST",{p_batch_id:batchId,p_legacy_batch_id:legacyBatchId});
}
export async function completeUniversalImportBatch(session:AuthSession,batchId:string,importedRows:number,skippedRows:number){
 return apiRequest("rpc/admin_complete_universal_import_batch",session,"POST",{p_batch_id:batchId,p_imported_rows:importedRows,p_skipped_rows:skippedRows});
}
export async function importAdminCompanyDirectoryBatch(session:AuthSession,batchId:string){
 return apiRequest("rpc/admin_import_company_directory_batch",session,"POST",{p_batch_id:batchId});
}
export async function getUniversalCompanyResearchHistory(session:AuthSession,rowIds:string[]){
 const ids=[...new Set(rowIds)].filter(id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)).slice(0,100);
 if(!ids.length)return [];
 return apiRequest("universal_import_company_research_runs?select=id,batch_id,import_row_id,resolution,sources,created_at&import_row_id=in."+encodeURIComponent("("+ids.join(",")+")")+"&order=created_at.desc&limit=300",session);
}
export async function applyCompanyResearchToImportRow(session:AuthSession,researchRunId:string){
 return apiRequest("rpc/admin_apply_company_research_to_import_row",session,"POST",{p_research_run_id:researchRunId});
}
export async function fetchLegacyCatalogueImportBatch(session:AuthSession,batchId:string){
 const rows=await apiRequest("admin_catalogue_import_batches?select=id,status,total_rows,staged_rows,imported_rows,skipped_rows,completed_at&id=eq."+encodeURIComponent(batchId)+"&limit=1",session);
 if(!rows?.length)throw new Error("The linked product-master transaction batch could not be found.");
 return rows[0];
}
export async function importAdminDistributorDistricts(session:AuthSession,accountId:string,batchId:string,rows:Array<Record<string,unknown>>){
 return apiRequest("rpc/admin_import_distributor_districts",session,"POST",{p_account_id:accountId,p_batch_id:batchId,p_rows:rows});
}


export type DistributorCatalogueImportSession = {
  id:string;account_id:string;created_by:string;file_name:string;file_sha256:string;file_size_bytes:number;file_path:string;
  total_rows:number;staged_rows:number;processed_rows:number;reviewed_rows:number;matched_rows:number;unmatched_rows:number;
  status:string;page_size:number;last_page:number;last_filter?:string;last_search?:string;last_processed_row:number;last_reviewed_row:number;last_saved_at:string;
  worker_last_error?:string|null;created_at:string;submitted_at?:string|null;completed_at?:string|null;
};
export async function uploadDistributorCatalogueImportFile(session:AuthSession,file:File,path:string){
  let activeSession=session;
  if(session.expires_at<=Math.floor(Date.now()/1000)+60){const refreshed=await loadAuthSession();if(!refreshed)throw new Error("Your session has expired. Sign in again.");activeSession=refreshed;}
  const encoded=path.split("/").map(encodeURIComponent).join("/");
  const response=await fetch(`${SUPABASE_URL}/storage/v1/object/distributor-catalogue-imports/${encoded}`,{
    method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`,"Content-Type":file.type||"application/octet-stream","x-upsert":"false"},body:file
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data?.message||data?.error||"The original import file could not be uploaded securely.");
  return data;
}
export async function downloadDistributorCatalogueImportFile(session:AuthSession,path:string){
  let activeSession=session;
  if(session.expires_at<=Math.floor(Date.now()/1000)+60){const refreshed=await loadAuthSession();if(!refreshed)throw new Error("Your session has expired. Sign in again.");activeSession=refreshed;}
  const encoded=path.split("/").map(encodeURIComponent).join("/");
  const response=await fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/distributor-catalogue-imports/${encoded}`,{
    headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`}
  });
  if(!response.ok)throw new Error("The original import file could not be retrieved.");
  return response.blob();
}
export async function createDistributorCatalogueImportSession(session:AuthSession,payload:Record<string,unknown>){
  const rows=await apiRequest("distributor_catalogue_import_sessions",session,"POST",payload);
  if(!Array.isArray(rows)||!rows[0])throw new Error("Import session could not be created.");
  return rows[0] as DistributorCatalogueImportSession;
}
export async function stageDistributorCatalogueImportRows(session:AuthSession,rows:Array<Record<string,unknown>>){
  if(!rows.length)return;
  return apiRequest("distributor_catalogue_import_rows?on_conflict=session_id%2Crow_number",session,"POST",rows,"resolution=ignore-duplicates,return=minimal");
}
export async function activateDistributorCatalogueImportSession(session:AuthSession,sessionId:string){
  return apiRequest("rpc/activate_distributor_catalogue_import_session",session,"POST",{p_session_id:sessionId});
}
export async function deleteDistributorCatalogueImportSession(session:AuthSession,sessionId:string){
  const result=await apiRequest("rpc/delete_distributor_catalogue_import_session",session,"POST",{p_session_id:sessionId});
  const filePath=typeof result==="string"?result:String(result||"");
  if(!filePath)return {fileDeleted:true};
  let activeSession=session;
  if(session.expires_at<=Math.floor(Date.now()/1000)+60){const refreshed=await loadAuthSession();if(!refreshed)throw new Error("Your session has expired. Sign in again.");activeSession=refreshed;}
  const encoded=filePath.split("/").map(encodeURIComponent).join("/");
  const response=await fetch(`${SUPABASE_URL}/storage/v1/object/distributor-catalogue-imports/${encoded}`,{
    method:"DELETE",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`}
  });
  return {fileDeleted:response.ok};
}
export async function fetchDistributorCatalogueImportSessions(session:AuthSession,accountId?:string){
  const filter=accountId?"&account_id=eq."+encodeURIComponent(accountId):"";
  return apiRequest("distributor_catalogue_import_sessions?select=id,account_id,created_by,file_name,file_sha256,file_size_bytes,file_path,total_rows,staged_rows,processed_rows,reviewed_rows,matched_rows,unmatched_rows,status,page_size,last_page,last_processed_row,last_reviewed_row,last_saved_at,last_filter,last_search,worker_last_error,created_at,submitted_at,completed_at&order=created_at.desc&limit=100"+filter,session);
}
export async function fetchDistributorCatalogueImportPage(session:AuthSession,sessionId:string,page:number,pageSize:number,filter="all",search=""){
  return apiRequest("rpc/fetch_distributor_catalogue_import_page",session,"POST",{p_session_id:sessionId,p_page:page,p_page_size:pageSize,p_filter:filter,p_search:search});
}
export async function saveDistributorCatalogueImportDecision(session:AuthSession,rowId:string,decision:string,options:{selectedProductId?:string;proposedCompanyId?:string;proposedCompanyName?:string;proposedProductName?:string;note?:string}={}){
  return apiRequest("rpc/save_distributor_catalogue_import_decision",session,"POST",{
    p_row_id:rowId,p_decision:decision,p_selected_product_id:options.selectedProductId||null,
    p_proposed_company_id:options.proposedCompanyId||null,p_proposed_company_name:options.proposedCompanyName||null,
    p_proposed_product_name:options.proposedProductName||null,p_note:options.note||null
  });
}
export async function setDistributorCatalogueImportProgress(session:AuthSession,sessionId:string,page:number,pageSize:number,pause=false,filter="all",search=""){
  return apiRequest("rpc/set_distributor_catalogue_import_progress",session,"POST",{p_session_id:sessionId,p_page:page,p_page_size:pageSize,p_pause:pause,p_filter:filter,p_search:search});
}
export async function submitDistributorCatalogueImportSession(session:AuthSession,sessionId:string){
  return apiRequest("rpc/submit_distributor_catalogue_import_session",session,"POST",{p_session_id:sessionId});
}
export async function adminOverrideDistributorCatalogueImportRow(session:AuthSession,rowId:string,selectedProductId:string,note:string){
  return apiRequest("rpc/admin_override_distributor_catalogue_import_row",session,"POST",{p_row_id:rowId,p_selected_product_id:selectedProductId,p_note:note});
}
export async function adminReviewDistributorCatalogueProposal(session:AuthSession,rowId:string,decision:"approved"|"rejected"|"linked_existing",note="",selectedProductId?:string){
  return apiRequest("rpc/admin_review_distributor_catalogue_proposal",session,"POST",{p_row_id:rowId,p_decision:decision,p_note:note||null,p_selected_product_id:selectedProductId||null});
}
export async function adminFinalizeDistributorCatalogueImportSession(session:AuthSession,sessionId:string){
  return apiRequest("rpc/admin_finalize_distributor_catalogue_import_session",session,"POST",{p_session_id:sessionId});
}
export async function searchDistributorCatalogueMasterProducts(session:AuthSession,query:string){
  const term=query.trim();if(term.length<2)return [];
  const tokens=[...new Set(term.toLowerCase().split(/[^a-z0-9]+/).filter(token=>token.length>0))].slice(0,6);
  if(!tokens.length)return [];
  const fields="id,name,company_id,subsidiary_company_id,strength_text,strength_value,strength_unit,dosage_form,release_type,route,salt_ester,composition,product_variant,companies(name,company_type),subsidiary_companies(name),product_company_roles(id,company_id,role,is_primary,verification_status,division_id,brand_id,companies(name),divisions(name),brands(name))";
  const filters=tokens.map(token=>`name.ilike.*${token}*`).join(",");
  const broad=await apiRequest("products?select="+fields+"&is_published=eq.true&or="+encodeURIComponent("("+filters+")")+"&order=name.asc&limit=60",session);
  const exact=await apiRequest("rpc/catalogue_exact_name_candidates",session,"POST",{p_name:term});
  const ids=(exact||[]).map((r:any)=>String(r.id)).filter((id:string)=>/^[0-9a-f-]{36}$/i.test(id));
  const exactRows=ids.length?await apiRequest("products?select="+fields+"&id=in.("+ids.join(",")+")&is_published=eq.true",session):[];
  const byId=new Map<string,any>();
  for(const row of [...(exactRows||[]),...(broad||[])])if(!byId.has(row.id))byId.set(row.id,row);
  return [...byId.values()].slice(0,60);
}
export async function getCatalogueAIResearchHistory(session:AuthSession,rowIds:string[]){
  const ids=[...new Set(rowIds)].filter(id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)).slice(0,100);
  if(!ids.length)return [];
  const filter=encodeURIComponent("("+ids.join(",")+")");
  return apiRequest("catalogue_ai_research_runs?select=id,session_id,import_row_id,provider,model,resolution,sources,created_at&import_row_id=in."+filter+"&order=created_at.desc&limit=300",session);
}
export async function searchDistributorCatalogueMasterCompanies(session:AuthSession,query:string){
  const term=query.trim();if(term.length<2)return [];
  const pattern=encodeURIComponent(term.replace(/[(),]/g," "));
  return apiRequest("companies?select=id,name&is_published=eq.true&name=ilike.*"+pattern+"*&order=name.asc&limit=30",session);
}

export async function retryDistributorCatalogueImportSession(session:AuthSession,sessionId:string){
  return apiRequest("rpc/retry_distributor_catalogue_import_session",session,"POST",{p_session_id:sessionId});
}


export async function fetchAdminProductCompanyRoles(session:AuthSession,productId:string){
  if(!productId) return [];
  return apiRequest("product_company_roles?select=id,product_id,company_id,role,division_id,brand_id,is_primary,source_url,evidence_note,verification_status,effective_from,effective_to,verified_by,verified_at,companies(name),divisions(name),brands(name)&product_id=eq."+encodeURIComponent(productId)+"&order=role.asc,created_at.asc",session);
}
export async function upsertAdminProductCompanyRole(session:AuthSession,payload:{productId:string;companyId:string;role:string;sourceUrl:string;evidenceNote?:string;divisionId?:string|null;brandId?:string|null;isPrimary?:boolean;effectiveFrom?:string|null;effectiveTo?:string|null}){
  return apiRequest("rpc/admin_upsert_product_company_role",session,"POST",{
    p_product_id:payload.productId,p_company_id:payload.companyId,p_role:payload.role,p_source_url:payload.sourceUrl,
    p_evidence_note:payload.evidenceNote||null,p_division_id:payload.divisionId||null,p_brand_id:payload.brandId||null,
    p_is_primary:!!payload.isPrimary,p_effective_from:payload.effectiveFrom||null,p_effective_to:payload.effectiveTo||null
  });
}
export async function setAdminProductCompanyRoleVerification(session:AuthSession,roleId:string,status:"verified"|"rejected"|"unverified"|"pending"){
  return apiRequest("rpc/admin_set_product_company_role_verification",session,"POST",{p_role_id:roleId,p_status:status});
}

export async function enqueueCatalogueResearch(session:AuthSession,sessionId:string,limit:number){
  return apiRequest("rpc/enqueue_catalogue_research",session,"POST",{p_session_id:sessionId,p_limit:limit});
}
export async function getCatalogueResearchProgress(session:AuthSession,sessionId:string){
  return apiRequest("rpc/catalogue_research_progress",session,"POST",{p_session_id:sessionId});
}
export async function controlCatalogueResearch(session:AuthSession,runId:string,action:"pause"|"resume"|"retry_failed"){
  return apiRequest("rpc/control_catalogue_research",session,"POST",{p_run_id:runId,p_action:action});
}
