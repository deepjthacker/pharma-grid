# Supabase Edge Functions

This directory is the version-controlled source location for Pharma Grid Edge Functions.

## Functions synchronized from the live project

| Function | Live version at audit | JWT verification | Purpose |
|---|---:|---|---|
| `invite-distributor` | 9 | Enabled | Distributor invitation and acceptance workflow |
| `send-pharma-notification` | 3 | Enabled | Authenticated platform notification workflow |
| `postal-location-test` | 13 | Enabled | Credential-safe diagnostic of data.gov.in, DNS and India Post connectivity |
| `postal-pincode-lookup` | 2 | Disabled intentionally | Public read-only India Post PIN lookup |

The two postal function sources were copied from the connected Pharma Grid Supabase project during the 2026-12-31 architecture audit. The inspected frontend currently reads `postal_pincode_directory` directly through PostgREST; no direct call to either postal Edge Function was found. Their deployed versions and source hashes were recorded by the Supabase function inventory:
- `postal-location-test`: version 13, deployment hash reported by Supabase `e9c95d45480f57a8c90b5fe1c331d3cd284e289c6c2ed5054ceefc7cdae161fd`
- `postal-pincode-lookup`: version 2, deployment hash reported by Supabase `7d450c87b348a213387fa05b968ca95a2a16e0ca61652293b6e5f7bbb8c11aab`

## Security notes

- `postal-location-test` requires a valid JWT and reads the `DATA_GOV_IN_API_KEY` secret from Edge Function environment variables. It is diagnostic only and does not write database records.
- `postal-pincode-lookup` has JWT verification disabled because it is a public read-only lookup. It accepts GET requests for a strictly validated six-digit PIN, uses India Post as an upstream source, returns no user/account data, and returns 422 when a PIN resolves to multiple districts or states.
- The public lookup uses permissive CORS because it is intended for browser use. Keep its response payload limited to PIN, district, state and source.
- Never put provider API keys, service-role keys or other secrets in this repository or browser code.

## Deployment control

Source synchronization does not deploy or replace the live functions. Any future function deployment must be reviewed against the live version, secrets, JWT setting and callers first. Keep the deployed JWT setting explicit; do not change it as a side effect of code refactoring.
