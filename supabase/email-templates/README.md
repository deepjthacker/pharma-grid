# Pharma Grid transactional email templates

These HTML templates are the source files for the Supabase Auth email templates. They are not active merely because they are committed to GitHub.

## Apply in Supabase

Open the Supabase project `kbpxncgwevpyynyfqaxo` → Authentication → Email Templates.

Copy the corresponding HTML file into each template's body and set the subject:

| Supabase template | Subject |
| --- | --- |
| Invite user | You are invited to Pharma Grid |
| Confirm signup | Verify your Pharma Grid email address |
| Reset password | Reset your Pharma Grid password |

Then open Authentication → Notifications / Security notifications (label may vary) and enable **Password changed**. Use `password_changed_notification.html` and subject **Your Pharma Grid password was changed**.

Keep the Supabase template variables exactly as written, especially `{{ .ConfirmationURL }}`. Do not replace it with a guessed URL or a manually constructed token.

## Delivery requirements

- SMTP sender must remain `Pharma Grid <noreply@pharmagrid.online>`.
- Disable click/open tracking or link rewriting for transactional auth emails in Resend, because Auth links are single-use.
- Confirm email verification is enabled for sign-up accounts.
- Confirm the redirect allow-list includes the public site, Admin and Distributor portal URLs used by the app.
- Test each template using a real test account. A successful SMTP/API acceptance is not proof of inbox delivery.

Distributor application and distributorship status emails are application notifications, not Supabase Auth templates. They will be implemented separately with server-side authorization and delivery/event tracking; never send these from the public browser using a secret API key.
