import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]!));
const makeHtml = (title: string, body: string) => '<div style="background:#f4f7fa;padding:30px 12px;font-family:Arial,sans-serif;color:#203047"><div style="max-width:600px;margin:auto;background:#fff;border:1px solid #e4eaf0;border-radius:14px;overflow:hidden"><div style="padding:22px;background:#0F294A;text-align:center"><img src="https://raw.githubusercontent.com/deepjthacker/pharma-grid/main/Pharma%20Grid.png" alt="Pharma Grid" style="max-width:190px;max-height:70px;object-fit:contain"></div><div style="padding:30px"><h2 style="color:#0F294A">' + title + '</h2><div style="font-size:15px;line-height:1.7">' + body + '</div><p style="margin-top:28px;color:#64748b;font-size:13px">Pharma Grid · pharmagrid.online</p></div><div style="height:5px;background:#25969E"></div></div></div>';
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed." });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return reply(401, { error: "Sign-in is required." });
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!url || !serviceKey || !resendKey) return reply(500, { error: "Notification service configuration is incomplete." });
  const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: authData, error: authError } = await db.auth.getUser(token);
  const user = authData?.user;
  if (authError || !user) return reply(401, { error: "Your sign-in session is invalid or expired." });
  let input: { event?: string; account_id?: string; claim_id?: string; decision?: string; note?: string };
  try { input = await req.json(); } catch { return reply(400, { error: "Invalid request body." }); }
  const registration = input.event === "registration_received";
  const accountReview = input.event === "account_review";
  const claimReview = input.event === "claim_review";
  if (!registration && !accountReview && !claimReview) return reply(400, { error: "Unsupported notification event." });
  let account: any; let claim: any; let recipient = ""; let subject = ""; let title = ""; let body = "";
  if (registration) {
    if (!input.account_id) return reply(400, { error: "Account ID is required." });
    const { data: membership, error: memberError } = await db.from("distributor_memberships").select("id").eq("account_id", input.account_id).eq("user_id", user.id).in("membership_status", ["active", "invited"]).maybeSingle();
    if (memberError || !membership) return reply(403, { error: "You are not authorised for this registration." });
    const { data, error } = await db.from("distributor_accounts").select("id,legal_business_name,login_email,contact_person").eq("id", input.account_id).maybeSingle();
    if (error || !data) return reply(404, { error: "Distributor registration not found." });
    account = data; recipient = String(account.login_email || user.email || "").trim().toLowerCase();
    subject = "We received your Pharma Grid registration"; title = "Registration received";
    body = '<p>Hello ' + esc(account.contact_person || account.legal_business_name) + ',</p><p>We have received the distributor registration for <b>' + esc(account.legal_business_name) + '</b>.</p><p>Your account is pending administrator review. Distributorship claims are reviewed separately. We will email you when a decision is recorded.</p>';
  } else {
    const { data: role, error: roleError } = await db.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (roleError || !role) return reply(403, { error: "Only administrators can send review notifications." });
    const decision = String(input.decision || "");
    const allowed = accountReview ? ["approved", "rejected", "correction_requested", "suspended"] : ["approved", "rejected", "correction_requested"];
    if (!allowed.includes(decision)) return reply(400, { error: "Invalid review decision." });
    if (accountReview) {
      const { data, error } = await db.from("distributor_accounts").select("id,legal_business_name,login_email,contact_person").eq("id", input.account_id || "").maybeSingle();
      if (error || !data) return reply(404, { error: "Reviewed distributor account not found." });
      account = data;
    } else {
      const { data, error } = await db.from("distributorship_claims").select("id,account_id,scope,requested_name,requested_parent_name,distributor_accounts(id,legal_business_name,login_email,contact_person)").eq("id", input.claim_id || "").maybeSingle();
      if (error || !data) return reply(404, { error: "Reviewed distributorship claim not found." });
      claim = data; account = data.distributor_accounts;
    }
    recipient = String(account?.login_email || "").trim().toLowerCase();
    const label = accountReview ? "Distributor account" : "Distributorship claim";
    const status: Record<string, string> = { approved: "approved", rejected: "not approved", correction_requested: "requires corrections", suspended: "suspended" };
    title = label + " " + status[decision]; subject = "Pharma Grid update: " + title.toLowerCase();
    const target = accountReview ? account.legal_business_name : [claim.requested_parent_name, claim.requested_name].filter(Boolean).join(" · ");
    body = '<p>Hello ' + esc(account.contact_person || account.legal_business_name) + ',</p><p>Your ' + label.toLowerCase() + ' for <b>' + esc(target) + '</b> has been <b>' + status[decision] + '</b>.</p>' +
      (input.note ? '<p><b>Administrator note:</b><br>' + esc(input.note).replace(/\n/g, "<br>") + '</p>' : '') +
      '<p>' + (decision === "approved" ? "You can sign in if login access has been issued separately." : decision === "correction_requested" ? "Please review the administrator note and submit the requested corrections." : "Contact the Pharma Grid administrator if you need clarification.") + '</p>';
  }
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) return reply(422, { error: "No valid distributor email is recorded. Update the account and retry." });
  const entityType = claimReview ? "distributorship_claim" : "distributor_account";
  const entityId = claimReview ? claim.id : account.id;
  let messageId: string | null = null; let failure: string | null = null;
  try {
    const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + resendKey, "Content-Type": "application/json" }, body: JSON.stringify({ from: "Pharma Grid <noreply@pharmagrid.online>", to: [recipient], subject, html: makeHtml(title, body) }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) failure = String(result.message || result.name || "Resend HTTP " + response.status);
    else messageId = result.id || null;
  } catch (e) { failure = e instanceof Error ? e.message : "Resend request failed."; }
  const { error: logError } = await db.from("email_delivery_events").insert({
    event_type: registration ? "registration_received" : (accountReview ? "account_" : "claim_") + input.decision,
    recipient_email: recipient, subject, entity_type: entityType, entity_id: entityId,
    provider_message_id: messageId, status: failure ? "failed" : "accepted", error_message: failure,
  });
  if (logError) console.error("Email event log failed:", logError.message);
  if (failure) return reply(502, { error: "The workflow was saved, but Resend did not accept the email.", logged: !logError });
  return reply(200, { success: true, status: "accepted", message: "Resend accepted the email; delivery is not yet confirmed.", provider_message_id: messageId, logged: !logError });
});
