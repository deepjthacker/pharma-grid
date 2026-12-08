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
  const raw=localStorage.getItem(SESSION_KEY);if(!raw)return null;
  try{const stored=JSON.parse(raw) as AuthSession;if(stored.expires_at>Math.floor(Date.now()/1000)+60)return stored;const data=await authRequest("token?grant_type=refresh_token",{refresh_token:stored.refresh_token});const next=toSession(data);saveSession(next);return next;}catch{saveSession(null);return null;}
}
export async function signUpWithEmail(email:string,password:string){
  const data=await authRequest("signup?redirect_to="+encodeURIComponent("https://deepjthacker.github.io/pharma-grid/app/"),{email:email.trim().toLowerCase(),password});
  const session=toSession(data.session||data);saveSession(session);return{session,needsEmailConfirmation:!session};
}
export async function signInWithEmail(email:string,password:string){
  const data=await authRequest("token?grant_type=password",{email:email.trim().toLowerCase(),password});
  const session=toSession(data);if(!session)throw new Error("Sign-in returned no session. Confirm your email address and try again.");saveSession(session);return session;
}
export async function signOut(session:AuthSession|null){
  try{if(session)await fetch(`${SUPABASE_URL}/auth/v1/logout`,{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${session.access_token}`}});}finally{saveSession(null);}
}
async function apiRequest(path:string,session:AuthSession,method="GET",body?:unknown){
  let activeSession=session;
  if(session.expires_at<=Math.floor(Date.now()/1000)+60){
    const refreshed=await loadAuthSession();
    if(!refreshed)throw new Error("Your session has expired. Please sign in again.");
    activeSession=refreshed;
  }
  const response=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{method,headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${activeSession.access_token}`,"Content-Type":"application/json",...(method==="POST"?{Prefer:"return=representation"}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(data?.message||data?.hint||data?.details||"Database request failed");return data;
}
export async function getAdminRole(session:AuthSession):Promise<boolean>{
  const rows=await apiRequest(`user_roles?select=role&user_id=eq.${encodeURIComponent(session.user.id)}`,session);
  return Array.isArray(rows)&&rows.some((row:any)=>row.role==="admin");
}
export async function submitDistributorRegistration(session:AuthSession,account:Record<string,unknown>,publicProfile:Record<string,unknown>,claims:Array<Record<string,unknown>>){
  return apiRequest("rpc/submit_distributor_registration",session,"POST",{p_account:account,p_public_profile:publicProfile,p_claims:claims});
}
export async function fetchAdminQueue(session:AuthSession,kind:"applications"|"claims"){
  const path=kind==="applications"
    ?"distributor_applications?select=id,account_id,status,submitted_at,distributor_accounts(legal_business_name,contact_person,contact_mobile,login_email,business_address,business_pincode,business_city_name,business_district_name,business_state_name,account_status)&status=in.(pending,correction_requested)&order=submitted_at.desc"
    :"distributorship_claims?select=id,account_id,scope,requested_name,requested_parent_name,status,submitted_at,distributor_accounts(legal_business_name,business_city_name,business_district_name,business_state_name,account_status)&status=eq.pending&distributor_accounts.account_status=eq.approved&order=submitted_at.desc";
  return apiRequest(path,session);
}
export async function reviewAdminItem(session:AuthSession,kind:"applications"|"claims",id:string,decision:"approved"|"rejected"|"correction_requested",note:string){
  const fn=kind==="applications"?"admin_review_distributor_account":"admin_review_distributorship_claim";
  const idKey=kind==="applications"?"p_account_id":"p_claim_id";
  return apiRequest(`rpc/${fn}`,session,"POST",{[idKey]:id,p_decision:decision,p_note:note||null});
}
