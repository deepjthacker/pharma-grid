import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { error: "Administrator sign-in is required." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json(500, { error: "The invitation service is not configured." });

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: userResult, error: userError } = await admin.auth.getUser(token);
  const caller = userResult?.user;
  if (userError || !caller) return json(401, { error: "Your administrator session is invalid or expired. Sign in again." });

  let body: { account_id?: string; action?: string };
  try { body = await req.json(); } catch { return json(400, { error: "A valid invitation request is required." }); }

  if (body.action === "accept") {
    const { data: pending, error: pendingError } = await admin
      .from("distributor_memberships")
      .select("id, account_id, membership_status")
      .eq("user_id", caller.id)
      .eq("membership_status", "invited");
    if (pendingError) return json(500, { error: "Could not verify the distributor invitation." });
    if (!pending || pending.length !== 1) return json(409, { error: "No single pending distributor invitation was found for this login. Contact the Pharma Grid administrator." });
    const { error: activateError } = await admin
      .from("distributor_memberships")
      .update({ membership_status: "active" })
      .eq("id", pending[0].id);
    if (activateError) return json(500, { error: "Your password was saved, but distributor access could not be activated. Contact the administrator." });
    return json(200, { success: true, message: "Distributor login activated." });
  }

  const { data: role, error: roleError } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", caller.id)
    .eq("role", "admin")
    .maybeSingle();
  if (roleError || !role) return json(403, { error: "Only Pharma Grid administrators can send distributor invitations." });

  const accountId = String(body.account_id || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId)) {
    return json(400, { error: "Select a valid distributor account." });
  }

  const { data: account, error: accountError } = await admin
    .from("distributor_accounts")
    .select("id, legal_business_name, login_email, account_status")
    .eq("id", accountId)
    .maybeSingle();
  if (accountError || !account) return json(404, { error: "The distributor record could not be found." });
  if (account.account_status !== "approved") return json(409, { error: "Only approved distributor accounts can receive login invitations." });

  const email = String(account.login_email || "").trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: "Add a valid account email to this distributor before sending an invitation." });

  const { data: existingMemberships, error: membershipLookupError } = await admin
    .from("distributor_memberships")
    .select("id, user_id, membership_status")
    .eq("account_id", accountId);
  if (membershipLookupError) return json(500, { error: "Could not check the distributor's existing login access." });
  if ((existingMemberships || []).some((membership: { membership_status: string }) => membership.membership_status === "active")) {
    return json(409, { error: "This distributor already has an active login linked to the account." });
  }
  if ((existingMemberships || []).some((membership: { membership_status: string }) => membership.membership_status === "invited")) {
    return json(409, { error: "An invitation has already been issued for this distributor. Resend support will be available in Login & Access Management." });
  }

  const redirectTo = "https://pharmagrid.online/distributor/?invite=1";
  const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { account_id: account.id, distributor_business_name: account.legal_business_name },
  });
  const invitedUser = inviteData?.user;
  if (inviteError || !invitedUser) {
    const message = inviteError?.message || "Supabase did not return an invited user.";
    if (/already|registered|exists/i.test(message)) {
      return json(409, { error: "This email already has a Pharma Grid login. Linking an existing login will be handled in Login & Access Management; no new account was created." });
    }
    return json(502, { error: "The invitation email could not be sent. Check Supabase Auth email delivery settings and try again." });
  }

  const { error: membershipError } = await admin
    .from("distributor_memberships")
    .upsert({
      account_id: account.id,
      user_id: invitedUser.id,
      member_role: "owner",
      membership_status: "invited",
    }, { onConflict: "account_id,user_id" });

  if (membershipError) {
    await admin.auth.admin.deleteUser(invitedUser.id);
    return json(500, { error: "The invitation could not be linked to the distributor record. The new login invitation was rolled back; correct the account and try again." });
  }

  return json(200, {
    success: true,
    email,
    business_name: account.legal_business_name,
    message: "Invitation email sent. Distributor access will activate after the recipient verifies the invitation and sets a password.",
  });
});
